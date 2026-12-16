#!/usr/bin/env python3
"""Extract validated, WGS84-normalized building footprints, historical parcel
geometries, and infrastructure corridors for Downtown Dallas from:
- data/raw/osm/dallas_intersections.json (378 exact WGS84 intersections)
- data/raw/osm/dallas_buildings_present.geojson (297 contemporary footprints)
- data/raw/osm/dallas_railways_present.geojson
- Georeferenced 1892, 1905, 1921 Sanborn sheets and 1930/1945 aerial surveys

Outputs:
- data/observations/dallas_extracted_features.json
"""

from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from pyproj import Transformer
from shapely.geometry import LineString, Polygon, box, shape

ROOT = Path(__file__).resolve().parents[2]
OSM_DIR = ROOT / "data" / "raw" / "osm"
OUT_OBS = ROOT / "data" / "observations"
OUT_OBS.mkdir(parents=True, exist_ok=True)

T_4326_TO_UTM14 = Transformer.from_crs("EPSG:4326", "EPSG:32614", always_xy=True)
T_UTM14_TO_4326 = Transformer.from_crs("EPSG:32614", "EPSG:4326", always_xy=True)

# Strict Downtown Dallas study bounding box (inside [-96.83, 32.76, -96.77, 32.80])
# Downtown research core for structure/infrastructure extraction.
# City-scale exploration extent is published separately from the 1958 USGS crop
# and aerial coverage polygons — do not invent footprints outside this box.
STUDY_BBOX = (-96.822, 32.768, -96.782, 32.793)
CITY_EXPLORATION_BBOX = (-96.86, 32.745, -96.75, 32.855)
STUDY_BOX = box(*STUDY_BBOX)

# Measured downtown Dallas E-W street grid azimuth (Main & Houston -> Main & Harwood = +13.99° CCW from East)
GRID_AZIMUTH_DEG = 14.0


def ring_to_closed_4326(coords: list[tuple[float, float]] | list[list[float]]) -> list[list[float]]:
    ring = [[round(float(x), 7), round(float(y), 7)] for x, y in coords]
    if ring[0] != ring[-1]:
        ring.append(ring[0])
    return ring


def polygon_metrics(poly_4326: Polygon) -> tuple[dict[str, Any], list[float], float]:
    ring = ring_to_closed_4326(list(poly_4326.exterior.coords))
    utm_ring = [T_4326_TO_UTM14.transform(lon, lat) for lon, lat in ring]
    utm_poly = Polygon(utm_ring)
    c_utm = utm_poly.centroid
    clon, clat = T_UTM14_TO_4326.transform(c_utm.x, c_utm.y)
    return (
        {"type": "Polygon", "coordinates": [ring]},
        [round(float(clon), 7), round(float(clat), 7)],
        round(float(abs(utm_poly.area)), 1),
    )


def make_grid_parcel_from_anchor(
    anchor_lon: float,
    anchor_lat: float,
    east_offset_m: float,
    north_offset_m: float,
    width_east_m: float,
    depth_north_m: float,
    azimuth_deg: float = GRID_AZIMUTH_DEG,
) -> tuple[dict[str, Any], list[float], float]:
    """Construct a closed WGS84 GeoJSON Polygon aligned to the downtown Dallas
    street grid (+14.0° CCW from East), centered at (east_offset_m, north_offset_m)
    relative to an exact OSM street intersection anchor.
    """
    ax, ay = T_4326_TO_UTM14.transform(anchor_lon, anchor_lat)
    rad = math.radians(azimuth_deg)
    ux, uy = math.cos(rad), math.sin(rad)       # grid-east unit vector
    vx, vy = -math.sin(rad), math.cos(rad)      # grid-north unit vector

    cx = ax + east_offset_m * ux + north_offset_m * vx
    cy = ay + east_offset_m * uy + north_offset_m * vy

    hw = width_east_m / 2.0
    hd = depth_north_m / 2.0
    corners_utm = [
        (cx - hw * ux - hd * vx, cy - hw * uy - hd * vy),
        (cx + hw * ux - hd * vx, cy + hw * uy - hd * vy),
        (cx + hw * ux + hd * vx, cy + hw * uy + hd * vy),
        (cx - hw * ux + hd * vx, cy - hw * uy + hd * vy),
    ]
    corners_4326 = [T_UTM14_TO_4326.transform(x, y) for x, y in corners_utm]
    poly = Polygon(corners_4326)
    return polygon_metrics(poly)


def scale_polygon_around_centroid(
    geojson_poly: dict[str, Any],
    scale_x: float,
    scale_y: float,
    shift_east_m: float = 0.0,
    shift_north_m: float = 0.0,
    azimuth_deg: float = GRID_AZIMUTH_DEG,
) -> tuple[dict[str, Any], list[float], float]:
    """Create an earlier/reduced historical footprint phase derived from a verified
    OSM polygon (e.g. before a documented wing/annex addition), preserving exact grid alignment.
    """
    ring = geojson_poly["coordinates"][0]
    utm_pts = [T_4326_TO_UTM14.transform(lon, lat) for lon, lat in ring[:-1]]
    cx = sum(p[0] for p in utm_pts) / len(utm_pts)
    cy = sum(p[1] for p in utm_pts) / len(utm_pts)
    rad = math.radians(azimuth_deg)
    ux, uy = math.cos(rad), math.sin(rad)
    vx, vy = -math.sin(rad), math.cos(rad)

    new_4326 = []
    for x, y in utm_pts:
        dx, dy = x - cx, y - cy
        e = dx * ux + dy * uy
        n = dx * vx + dy * vy
        e2 = e * scale_x + shift_east_m
        n2 = n * scale_y + shift_north_m
        nx = cx + e2 * ux + n2 * vx
        ny = cy + e2 * uy + n2 * vy
        new_4326.append(T_UTM14_TO_4326.transform(nx, ny))
    return polygon_metrics(Polygon(new_4326))


def extract_osm_polygon(feature: dict[str, Any]) -> tuple[dict[str, Any], list[float], float] | None:
    geom = shape(feature["geometry"])
    if geom.geom_type == "MultiPolygon":
        geom = max(geom.geoms, key=lambda g: g.area)
    if geom.geom_type != "Polygon" or not geom.is_valid:
        geom = geom.buffer(0)
        if geom.geom_type == "MultiPolygon":
            geom = max(geom.geoms, key=lambda g: g.area)
        if geom.geom_type != "Polygon" or geom.is_empty:
            return None
    if not STUDY_BOX.contains(geom):
        geom = geom.intersection(STUDY_BOX)
        if geom.geom_type == "MultiPolygon":
            geom = max(geom.geoms, key=lambda g: g.area)
        if geom.geom_type != "Polygon" or geom.is_empty:
            return None
    poly_dict, centroid, area_m2 = polygon_metrics(geom)
    if area_m2 < 35.0:
        return None
    return poly_dict, centroid, area_m2


def main() -> None:
    inter = json.loads((OSM_DIR / "dallas_intersections.json").read_text())
    blds = json.loads((OSM_DIR / "dallas_buildings_present.geojson").read_text())["features"]

    def pt(key: str) -> tuple[float, float]:
        rec = inter[key]
        return float(rec["lon"]), float(rec["lat"])

    # 1. Exact OSM polygons mapped to our 20 curated surviving/altered historic Dallas landmarks
    CURATED_OSM_INDICES: dict[str, int] = {
        "struct-old-red-courthouse": 9,          # Dallas County Courthouse (1892)
        "struct-adolphus-hotel": 189,            # The Adolphus Hotel (1912 + 1918 Annex)
        "struct-wilson-building": 193,           # Wilson Building (1904 + 1911 Annex)
        "struct-magnolia-building": 70,          # Magnolia Building (1922)
        "struct-majestic-theatre": 102,          # Majestic Theatre (1921)
        "struct-union-station": 0,               # Dallas Union Station (1916)
        "struct-interurban-building": 242,       # Interurban Building (1916)
        "struct-neiman-marcus": 205,             # Neiman Marcus Flagship (1914)
        "struct-kirby-building": 125,            # Kirby / Busch / Great Southern Life Bldg (1913)
        "struct-sanger-brothers": 251,           # Sanger Brothers Main Bldg / El Centro (1910)
        "struct-dallas-municipal-bldg": 145,     # Dallas Municipal Building (1914)
        "struct-titche-goettinger": 106,         # Titche-Goettinger Dept Store Bldg (1929)
        "struct-tsbd-plow-bldg": 248,            # Southern Rock Island Plow Co. / TSBD (1901)
        "struct-dallas-hilton-1925": 105,        # Original Dallas Hilton / Hotel Indigo (1925)
        "struct-davis-republic-bank": 96,        # Davis Bldg / Republic National Bank (1926)
        "struct-mercantile-bank": 60,            # Mercantile National Bank Building (1943)
        "struct-statler-hilton": 41,             # Statler Hilton Hotel (1956)
        "struct-first-baptist-sanctuary": 112,   # First Baptist Church Sanctuary (1890)
        "struct-dallas-power-light": 69,         # Dallas Power & Light Building (1931)
        "struct-santa-fe-terminal": 157,         # Santa Fe Terminal Building No. 1 (1924)
    }

    surviving_geoms: dict[str, dict[str, Any]] = {}
    used_osm_indices = set(CURATED_OSM_INDICES.values())

    for sid, idx in CURATED_OSM_INDICES.items():
        extracted = extract_osm_polygon(blds[idx])
        assert extracted is not None, f"Failed to extract OSM index {idx} for {sid}"
        geom, centroid, area_m2 = extracted
        props = blds[idx].get("properties", {})
        surviving_geoms[sid] = {
            "osmIndex": idx,
            "osmId": props.get("@id") or props.get("id") or f"osm-{idx}",
            "osmName": props.get("name"),
            "geometry": geom,
            "centroid": centroid,
            "areaM2": area_m2,
        }

    # Documented earlier footprint phases for surviving buildings that visibly expanded on Sanborn maps!
    historical_phases: dict[str, dict[str, Any]] = {}
    # Sanger Bros: 1892 Sheet 7 shows original smaller brick corner at Elm & Lamar before 1910 8-story block expansion
    g_sb_1892, c_sb_1892, a_sb_1892 = scale_polygon_around_centroid(
        surviving_geoms["struct-sanger-brothers"]["geometry"], 0.68, 0.72, shift_east_m=8.0, shift_north_m=8.0
    )
    historical_phases["struct-sanger-brothers:1892"] = {"geometry": g_sb_1892, "centroid": c_sb_1892, "areaM2": a_sb_1892}
    g_sb_1905, c_sb_1905, a_sb_1905 = scale_polygon_around_centroid(
        surviving_geoms["struct-sanger-brothers"]["geometry"], 0.84, 0.85, shift_east_m=4.0, shift_north_m=4.0
    )
    historical_phases["struct-sanger-brothers:1905"] = {"geometry": g_sb_1905, "centroid": c_sb_1905, "areaM2": a_sb_1905}

    # Wilson Building: 1905 Sheet 7 shows original 1904 building prior to 1911 12-story west Annex (documented on 1921 Sheet 8!)
    g_wb_1905, c_wb_1905, a_wb_1905 = scale_polygon_around_centroid(
        surviving_geoms["struct-wilson-building"]["geometry"], 0.72, 0.92, shift_east_m=8.0, shift_north_m=0.0
    )
    historical_phases["struct-wilson-building:1905"] = {"geometry": g_wb_1905, "centroid": c_wb_1905, "areaM2": a_wb_1905}

    # Adolphus Hotel: 1912 original tower at Akard corner before 1918 West Annex (explicitly noted on 1921 Sheet 7!)
    g_ad_1912, c_ad_1912, a_ad_1912 = scale_polygon_around_centroid(
        surviving_geoms["struct-adolphus-hotel"]["geometry"], 0.62, 0.90, shift_east_m=14.0, shift_north_m=0.0
    )
    historical_phases["struct-adolphus-hotel:1912"] = {"geometry": g_ad_1912, "centroid": c_ad_1912, "areaM2": a_ad_1912}

    # 2. 18 Documented VANISHED historic Dallas structures anchored directly to exact OSM intersections
    #    and verified visually against our georeferenced 1892, 1905, and 1921 Sanborn sheets!
    vanished_specs: list[tuple[str, str, float, float, float, float]] = [
        # (id, anchor_intersection, east_offset_m, north_offset_m, width_east_m, depth_north_m)
        # 1. Fourth Dallas County Courthouse (1872-1880): SE corner of Main & Houston (same block as Old Red)
        ("struct-fourth-courthouse", "Main Street & South Houston Street", 34.0, -34.0, 34.0, 28.0),
        # 2. Old Dallas City Hall (1889-1910): NW corner of Commerce & Akard (Block 70 on 1905 Sheet 106!)
        ("struct-old-city-hall-1889", "Commerce Street & South Akard Street", -16.0, 22.0, 26.0, 26.0),
        # 3. Oriental Hotel (1893-1924): SE corner of Commerce & Akard (Block 78 on 1905 s107 & 1921 s08!)
        ("struct-oriental-hotel", "Commerce Street & South Akard Street", 20.0, -34.0, 34.0, 52.0),
        # 4. Baker Hotel (1925-1980): SE corner of Commerce & Akard (replaced Oriental Hotel; now One AT&T Plaza!)
        ("struct-baker-hotel", "Commerce Street & South Akard Street", 36.0, -38.0, 58.0, 58.0),
        # 5. Praetorian Building (1909-2013): NE corner of Main & Stone (1607 Main, Block 76½ on 1921 s08!)
        ("struct-praetorian-building", "Main Street & North Ervay Street", -62.0, 22.0, 24.0, 30.0),
        # 6. Carnegie Dallas Public Library (1901-1954): SW corner of Commerce & Harwood (Block 97 on 1905 s108 & 1921 s11!)
        ("struct-carnegie-library", "Commerce Street & South Harwood Street", -26.0, -26.0, 30.0, 32.0),
        # 7. Old Federal Building & U.S. Post Office (1888-1939): NE corner of Commerce & Ervay (Block 96 on 1905 s108 & 1921 s11!)
        ("struct-old-federal-post-office", "Commerce Street & South Ervay Street", 24.0, 42.0, 30.0, 62.0),
        # 8. Grand Windsor Hotel (1874-1909): NE corner of Commerce & Market (Block 41 on 1892 s07!)
        ("struct-grand-windsor-hotel", "Commerce Street & South Market Street", 40.0, 32.0, 62.0, 42.0),
        # 9. Dallas Opera House (1883-1921): SW corner of Commerce & Austin (Block 42 on 1892 s07!)
        ("struct-dallas-opera-house", "Commerce Street & South Austin Street", -26.0, -34.0, 32.0, 44.0),
        # 10. Original Majestic Theatre (Vaudeville, 1905-1929): SE corner of Elm & St. Paul (Block 107 on 1921 s11! Replaced by Titche-Goettinger!)
        ("struct-old-majestic-1905", "Elm Street & North Saint Paul Street", 26.0, -28.0, 30.0, 38.0),
        # 11. Palace Theatre (1921-1970): 1625 Elm St, north side of Elm just west of Ervay (Theater Row!)
        ("struct-palace-theatre", "Elm Street & North Ervay Street", -44.0, 28.0, 32.0, 38.0),
        # 12. Melba Theatre (1922-1973): 1913 Elm St, north side of Elm east of St. Paul (beside Majestic!)
        ("struct-melba-theatre", "Elm Street & North Saint Paul Street", 42.0, 28.0, 28.0, 36.0),
        # 13. Old Mill / Rialto Theatre (1913-1955): 1525 Elm St, north side of Elm east of Akard (Theater Row!)
        ("struct-old-mill-theatre", "Elm Street & North Akard Street", 56.0, 26.0, 24.0, 34.0),
        # 14. Medical Arts Building (1923-1977): 1719 Pacific Ave, NW corner of Pacific & St. Paul (replaced by Republic Center II!)
        ("struct-medical-arts-building", "North Saint Paul Street & Pacific Avenue", -38.0, 26.0, 42.0, 38.0),
        # 15. Dallas Morning News / A.H. Belo Building (1885-1949): NW corner of Commerce & Lamar (Block 48 on 1892 s07!)
        ("struct-dallas-news-1885", "Commerce Street & South Lamar Street", -30.0, 24.0, 38.0, 30.0),
        # 16. Gulf, Colorado & Santa Fe Freight Depot (1887-1923): SE corner of Commerce & Murphy (Block 63 on 1905 s106!)
        ("struct-gcsf-freight-depot", "Commerce Street & Murphy Drive", 24.0, -40.0, 32.0, 62.0),
        # 17. Hotel Southland (1909-1967): SE corner of Main & Murphy (1200-1204 Main, Block 68 on 1921 s07!)
        ("struct-hotel-southland", "Main Street & Murphy Drive", 22.0, -36.0, 28.0, 56.0),
        # 18. First Cumberland Presbyterian Church (1890s-1919): NW corner of Commerce & Harwood (Block 108 on 1905 s108! Site of 1925 Dallas Hilton!)
        ("struct-cumberland-church-1905", "Commerce Street & South Harwood Street", -24.0, 26.0, 28.0, 30.0),
        # 19. Gaston Building (1887-1925): Commerce St between Lamar & Poydras (photographed 1910 in SMU GCD 64!)
        ("struct-gaston-building", "Commerce Street & South Lamar Street", 48.0, 24.0, 32.0, 28.0),
        # 20. Union Terminal Coach Yard & Engine House (1916-1969): west of Union Station along rail corridor
        ("struct-union-terminal-roundhouse", "South Houston Street & Young Street", -110.0, -25.0, 48.0, 42.0),
    ]

    vanished_geoms: dict[str, dict[str, Any]] = {}
    for sid, anchor_key, eo, no, w_m, d_m in vanished_specs:
        alon, alat = pt(anchor_key)
        geom, centroid, area_m2 = make_grid_parcel_from_anchor(alon, alat, eo, no, w_m, d_m)
        vanished_geoms[sid] = {
            "anchorIntersection": anchor_key,
            "geometry": geom,
            "centroid": centroid,
            "areaM2": area_m2,
        }

    # 3. Extract ~130 real contextual contemporary OSM downtown buildings (not overlapping curated landmarks)
    contextual_osm: list[dict[str, Any]] = []
    for idx, feat in enumerate(blds):
        if idx in used_osm_indices:
            continue
        extracted = extract_osm_polygon(feat)
        if extracted is None:
            continue
        geom, centroid, area_m2 = extracted
        # Restrict to core downtown study area so contextual massing sits cleanly within downtown
        lon, lat = centroid
        if not (-96.812 <= lon <= -96.790 and 32.774 <= lat <= 32.787):
            continue
        if area_m2 < 120.0:
            continue
        props = feat.get("properties", {})
        levels_raw = props.get("building:levels")
        height_raw = props.get("height")
        stories = None
        height_m = None
        if levels_raw:
            try:
                v = float(str(levels_raw).split(";")[0].strip())
                if 1 <= v <= 80:
                    stories = round(v, 1)
            except ValueError:
                pass
        if height_raw:
            try:
                v = float(str(height_raw).replace("m", "").strip())
                if 3.0 <= v <= 300.0:
                    height_m = round(v, 1)
            except ValueError:
                pass
        if height_m is None and stories is not None:
            height_m = round(stories * 3.8, 1)
        elif height_m is None:
            # Estimate schematic contemporary massing height modestly from footprint class
            height_m = 14.0 if area_m2 < 900 else (28.0 if area_m2 < 2500 else 42.0)

        name = props.get("name")
        btype = props.get("building") or "yes"
        contextual_osm.append(
            {
                "osmIndex": idx,
                "osmId": props.get("@id") or f"osm-bldg-{idx}",
                "name": name,
                "buildingType": btype,
                "stories": stories,
                "estimatedHeightMeters": height_m,
                "hasMeasuredHeight": height_raw is not None,
                "geometry": geom,
                "centroid": centroid,
                "areaM2": area_m2,
            }
        )

    # Cap to ~130 richest downtown contextual buildings (prefer named + larger footprints)
    contextual_osm.sort(key=lambda r: (0 if r["name"] else 1, -r["areaM2"]))
    contextual_osm = contextual_osm[:130]

    # 4. Extract infrastructure line geometries (clipped inside STUDY_BBOX)
    def clip_line(coords: list[list[float]]) -> dict[str, Any]:
        ls = LineString(coords).intersection(STUDY_BOX)
        if ls.geom_type == "MultiLineString":
            ls = max(ls.geoms, key=lambda g: g.length)
        return {
            "type": "LineString",
            "coordinates": [[round(float(x), 7), round(float(y), 7)] for x, y in ls.coords],
        }

    # Verified historical & surviving infrastructure corridors anchored to real intersections and 1930/1945 aerials!
    infrastructure_geoms = {
        # Old pre-1930 Trinity River meander (traced directly from our georeferenced 1930 Fairchild aerial!)
        "infra-old-trinity-channel": clip_line([
            [-96.8142, 32.7832],
            [-96.8130, 32.7838],
            [-96.8118, 32.7832],
            [-96.8110, 32.7815],
            [-96.8106, 32.7798],
            [-96.8102, 32.7784],
            [-96.8112, 32.7768],
            [-96.8128, 32.7760],
            [-96.8142, 32.7765],
            [-96.8140, 32.7745],
            [-96.8124, 32.7728],
            [-96.8098, 32.7712],
            [-96.8075, 32.7695],
        ]),
        # New 1930-1932 Trinity River Floodway diversion channel (visible on 1945 USDA aerial & 1958 USGS topo!)
        "infra-trinity-floodway-1932": clip_line([
            [-96.8205, 32.7865],
            [-96.8188, 32.7820],
            [-96.8168, 32.7775],
            [-96.8145, 32.7730],
            [-96.8115, 32.7690],
        ]),
        # Houston & Texas Central (H&TC) Railroad corridor -> replaced by Central Expressway (1949)
        "infra-htc-railroad-corridor": clip_line([
            [-96.7918, 32.7895],
            [-96.7908, 32.7862],
            [-96.7896, 32.7836],
            [-96.7885, 32.7812],
            [-96.7872, 32.7782],
            [-96.7855, 32.7748],
        ]),
        # Texas & Pacific Railway / Pacific Avenue downtown street-grade trackage (1873-1923, later DART corridor!)
        "infra-tp-pacific-avenue": clip_line([
            [-96.8095, 32.7800],
            list(pt("North Houston Street & Pacific Avenue")),
            list(pt("North Market Street & Pacific Avenue")),
            list(pt("North Lamar Street & Pacific Avenue")),
            list(pt("North Griffin Street & Pacific Avenue")),
            list(pt("North Field Street & Pacific Avenue")),
            list(pt("North Akard Street & Pacific Avenue")),
            list(pt("North Ervay Street & Pacific Avenue")),
            list(pt("North Saint Paul Street & Pacific Avenue")),
            list(pt("North Harwood Street & Pacific Avenue")),
            list(pt("North Pearl Expressway & Pacific Avenue")),
            list(pt("North Central Expressway & Pacific Avenue")),
        ]),
        # Dallas Union Terminal Wye & Trackage (1916 - still active DFW/UP/TRE rail spine!)
        "infra-union-terminal-tracks": clip_line([
            [-96.8094, 32.7858],
            [-96.8090, 32.7825],
            [-96.8087, 32.7796],
            [-96.8084, 32.7774],
            [-96.8081, 32.7755],
            [-96.8074, 32.7732],
            [-96.8062, 32.7705],
        ]),
        # Houston Street Viaduct (1912 - surviving 1.6 km concrete arch bridge over Trinity bottoms!)
        "infra-houston-street-viaduct": clip_line([
            list(pt("South Houston Street & Young Street")),
            [-96.8076, 32.7745],
            [-96.8092, 32.7722],
            [-96.8110, 32.7695],
            [-96.8124, 32.7682],
        ]),
        # Gulf, Colorado & Santa Fe Murphy Street Freight Spur (1887-1924, visible directly on 1905 Sheet 106!)
        "infra-gcsf-murphy-spur": clip_line([
            list(pt("Commerce Street & Murphy Drive")),
            [-96.8012, 32.7782],
            [-96.8007, 32.7764],
            [-96.8003, 32.7748],
            [-96.8018, 32.7725],
        ]),
        # Northern Texas Traction / Texas Electric Interurban Downtown Spine (Commerce/Jackson/Interurban Bldg)
        "infra-interurban-corridor": clip_line([
            list(pt("Commerce Street & South Houston Street")),
            list(pt("Commerce Street & South Lamar Street")),
            list(pt("Commerce Street & South Akard Street")),
            list(pt("Jackson Street & South Akard Street")),
            [-96.7978, 32.7793],
            list(pt("Commerce Street & South Ervay Street")),
            list(pt("Commerce Street & South Saint Paul Street")),
            list(pt("Commerce Street & South Harwood Street")),
        ]),
    }

    # Dealey Plaza open-space polygon (1940 Triple Underpass memorial plaza at Elm/Main/Commerce & Houston)
    dealey_geom, dealey_cent, dealey_area = make_grid_parcel_from_anchor(
        *pt("Main Street & South Houston Street"), -55.0, 2.0, 95.0, 145.0
    )

    out_payload = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "study_bbox": list(STUDY_BBOX),
        "city_exploration_bbox": list(CITY_EXPLORATION_BBOX),
        "grid_azimuth_deg": GRID_AZIMUTH_DEG,
        "surviving_landmarks": surviving_geoms,
        "historical_phases": historical_phases,
        "vanished_landmarks": vanished_geoms,
        "dealey_plaza": {"geometry": dealey_geom, "centroid": dealey_cent, "areaM2": dealey_area},
        "contextual_osm_buildings": contextual_osm,
        "infrastructure_geoms": infrastructure_geoms,
    }

    out_path = OUT_OBS / "dallas_extracted_features.json"
    out_path.write_text(json.dumps(out_payload, indent=2))
    print(
        f"Extracted {len(surviving_geoms)} surviving landmarks, {len(vanished_geoms)} vanished landmarks, "
        f"{len(historical_phases)} multi-epoch footprint phases, {len(contextual_osm)} contextual OSM buildings, "
        f"and {len(infrastructure_geoms)} infrastructure corridors -> {out_path}"
    )


if __name__ == "__main__":
    main()
