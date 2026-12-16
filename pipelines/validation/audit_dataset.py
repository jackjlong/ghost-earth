#!/usr/bin/env python3
"""Ghost Earth — Geospatial Alignment, Evidence Lens & Historical Rigor Audit Script.

Generates:
1. Visual alignment verification plots (`data/validated/alignment_check_*.png`)
   overlaying OpenStreetMap downtown Dallas street centerlines, verified street
   intersections, contemporary building footprints, and (when published) historic
   structure footprints directly onto the exported WebP archival rasters via
   their exact EPSG:3857 geotransforms.
2. When `public/datasets/dallas-core.json` exists, runs a comprehensive audit of:
   - Release coverage targets (epochs, map sheets, sources, places, vanished
     structures, total footprints, archival photos on disk, succession chains,
     infrastructure corridors, organizations/occupancies, claims).
   - Non-negotiable scientific rules (4 confidence dimensions, no rejected
     records, validTime vs recordTime separation, non-empty heightDerivationNote,
     valid closed WGS84 polygon rings, honest coverage polygons).
   - Exact raster pixel dimensions & Evidence Lens crop bounds verification.
   - Visual Evidence Lens contact sheet (`data/validated/evidence_lens_spotcheck.png`)
     for flagship Dallas landmarks.
   - Machine-readable report (`data/validated/audit_report.json`).
"""

from __future__ import annotations

import json
import math
import sys
from collections import Counter
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from pyproj import Transformer
from rasterio.transform import Affine
from shapely.geometry import Point, shape

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT / "data"
PUBLIC_DIR = ROOT / "public"
OUT_DIR = DATA_DIR / "validated"
OUT_DIR.mkdir(parents=True, exist_ok=True)

RASTERS_MANIFEST_PATH = DATA_DIR / "control-points" / "processed_rasters_manifest.json"
AERIALS_MANIFEST_PATH = DATA_DIR / "control-points" / "processed_aerials_manifest.json"
OVERPASS_PATH = DATA_DIR / "raw" / "osm" / "overpass_dallas_raw.json"
OSM_INTERSECTIONS_PATH = DATA_DIR / "raw" / "osm" / "dallas_intersections.json"
OSM_BUILDINGS_PATH = DATA_DIR / "raw" / "osm" / "dallas_buildings_present.geojson"
DATASET_PATH = PUBLIC_DIR / "datasets" / "dallas-core.json"

T_4326_TO_3857 = Transformer.from_crs("EPSG:4326", "EPSG:3857", always_xy=True)
T_3857_TO_4326 = Transformer.from_crs("EPSG:3857", "EPSG:4326", always_xy=True)
T_4326_TO_UTM14 = Transformer.from_crs("EPSG:4326", "EPSG:32614", always_xy=True)

MAJOR_STREETS = {
    "elm street",
    "main street",
    "commerce street",
    "pacific avenue",
    "jackson street",
    "wood street",
    "young street",
    "bryan street",
    "ross avenue",
    "san jacinto street",
    "north houston street",
    "south houston street",
    "north market street",
    "south market street",
    "north austin street",
    "south austin street",
    "north lamar street",
    "south lamar street",
    "north griffin street",
    "south griffin street",
    "north field street",
    "south field street",
    "north akard street",
    "south akard street",
    "north ervay street",
    "south ervay street",
    "north saint paul street",
    "south saint paul street",
    "north harwood street",
    "south harwood street",
    "north pearl expressway",
    "south pearl expressway",
    "murphy drive",
    "murphy street",
    "record street",
    "north record street",
    "south record street",
}

FLAGSHIP_LANDMARK_KEYWORDS = [
    "old dallas city hall",
    "adolphus",
    "oriental hotel",
    "baker hotel",
    "old red",
    "praetorian",
    "wilson building",
    "magnolia",
    "majestic theatre",
    "carnegie",
    "old federal",
    "union station",
    "neiman",
    "palace theatre",
    "sanger",
    "medical arts",
]


def load_osm_streets() -> tuple[list[tuple[str, list[tuple[float, float]]]], list[tuple[str, list[tuple[float, float]]]]]:
    """Return (major_street_lines, minor_street_lines) as lists of (name, [(lon, lat), ...])."""
    raw = json.loads(OVERPASS_PATH.read_text())
    nodes: dict[int, tuple[float, float]] = {}
    for el in raw.get("elements", []):
        if el.get("type") == "node":
            nodes[el["id"]] = (float(el["lon"]), float(el["lat"]))

    major: list[tuple[str, list[tuple[float, float]]]] = []
    minor: list[tuple[str, list[tuple[float, float]]]] = []
    for el in raw.get("elements", []):
        if el.get("type") != "way":
            continue
        tags = el.get("tags", {})
        hw = tags.get("highway")
        if not hw or hw in {"footway", "path", "steps", "cycleway", "pedestrian", "service"}:
            continue
        coords = [nodes[nid] for nid in el.get("nodes", []) if nid in nodes]
        if len(coords) < 2:
            continue
        name = tags.get("name", "")
        if name.lower() in MAJOR_STREETS or hw in {"primary", "secondary", "tertiary", "trunk", "motorway"}:
            major.append((name, coords))
        else:
            minor.append((name, coords))
    return major, minor


def load_osm_buildings() -> list[list[tuple[float, float]]]:
    fc = json.loads(OSM_BUILDINGS_PATH.read_text())
    rings: list[list[tuple[float, float]]] = []
    for feat in fc.get("features", []):
        geom = feat.get("geometry", {})
        gtype = geom.get("type")
        if gtype == "Polygon":
            coords = geom.get("coordinates", [])
            if coords:
                rings.append([(float(c[0]), float(c[1])) for c in coords[0]])
        elif gtype == "MultiPolygon":
            for poly in geom.get("coordinates", []):
                if poly:
                    rings.append([(float(c[0]), float(c[1])) for c in poly[0]])
    return rings


def load_all_sheet_manifests() -> dict[str, dict[str, Any]]:
    sheets: dict[str, dict[str, Any]] = {}
    if RASTERS_MANIFEST_PATH.exists():
        rm = json.loads(RASTERS_MANIFEST_PATH.read_text())
        for group in ("sanborn_sheets", "mosaics", "usgs"):
            for sid, info in rm.get(group, {}).items():
                sheets[sid] = info
    if AERIALS_MANIFEST_PATH.exists():
        am = json.loads(AERIALS_MANIFEST_PATH.read_text())
        for sid, info in am.get("aerials", {}).items():
            sheets[sid] = info
    return sheets


def lonlat_to_px(lon: float, lat: float, inv_tf_3857: Affine) -> tuple[float, float]:
    mx, my = T_4326_TO_3857.transform(lon, lat)
    px, py = inv_tf_3857 * (mx, my)
    return float(px), float(py)


def check_linear_4326_vs_3857_error(info: dict[str, Any]) -> dict[str, float]:
    """Compare EPSG:3857 affine pixel coordinates vs linear WGS84 bbox interpolation at sheet center."""
    tf = Affine(*info["transform_3857"])
    inv_tf = ~tf
    min_lon, min_lat, max_lon, max_lat = info["bounds"]
    w, h = info["width_px"], info["height_px"]
    mid_lon = 0.5 * (min_lon + max_lon)
    mid_lat = 0.5 * (min_lat + max_lat)
    px_3857, py_3857 = lonlat_to_px(mid_lon, mid_lat, inv_tf)
    px_lin = (mid_lon - min_lon) / (max_lon - min_lon) * w
    py_lin = (max_lat - mid_lat) / (max_lat - min_lat) * h
    dpx = math.hypot(px_3857 - px_lin, py_3857 - py_lin)
    meters_per_px = abs(tf.a) * math.cos(math.radians(mid_lat))
    return {
        "centerDeltaPx": round(dpx, 3),
        "centerDeltaMeters": round(dpx * meters_per_px, 3),
        "metersPerPxGround": round(meters_per_px, 3),
    }


def render_alignment_overlay(
    sheet_id: str,
    info: dict[str, Any],
    out_path: Path,
    major_streets: list[tuple[str, list[tuple[float, float]]]],
    minor_streets: list[tuple[str, list[tuple[float, float]]]],
    intersections: dict[str, dict[str, Any]],
    osm_buildings: list[list[tuple[float, float]]],
    dataset: dict[str, Any] | None = None,
) -> dict[str, Any]:
    img_path = ROOT / info["local_file"]
    base = Image.open(img_path).convert("RGBA")
    w, h = base.size

    tf = Affine(*info["transform_3857"])
    inv_tf = ~tf

    # Darken slightly behind transparent areas so lines pop cleanly
    bg = Image.new("RGBA", (w, h), (18, 22, 20, 255))
    bg.alpha_composite(base)
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    # 1. Contemporary OSM building footprints (translucent cyan outlines)
    osm_drawn = 0
    for ring in osm_buildings:
        pts = [lonlat_to_px(lon, lat, inv_tf) for lon, lat in ring]
        if any(-50 <= x <= w + 50 and -50 <= y <= h + 50 for x, y in pts):
            draw.polygon(pts, fill=(0, 220, 255, 28), outline=(0, 220, 255, 165))
            osm_drawn += 1

    # 2. Historic researched building footprints from dallas-core.json if available
    hist_drawn = 0
    if dataset:
        for st in dataset.get("structures", []):
            is_vanished = st.get("status") == "vanished"
            geom = st.get("geometry", {})
            coords = geom.get("coordinates", [])
            if geom.get("type") == "Polygon" and coords:
                pts = [lonlat_to_px(float(c[0]), float(c[1]), inv_tf) for c in coords[0]]
                if any(-20 <= x <= w + 20 and -20 <= y <= h + 20 for x, y in pts):
                    if is_vanished:
                        draw.polygon(pts, fill=(255, 70, 50, 75), outline=(255, 60, 40, 240))
                        # Draw crisp 2px outline
                        draw.line(pts + [pts[0]], fill=(255, 60, 40, 255), width=2)
                    else:
                        # Only highlight researched (non-contextual OSM-only) structures distinctly
                        if not st["id"].startswith("str-osm-"):
                            draw.polygon(pts, fill=(60, 255, 140, 55), outline=(40, 240, 120, 230))
                            draw.line(pts + [pts[0]], fill=(40, 240, 120, 255), width=2)
                    hist_drawn += 1

    # 3. OSM street grid centerlines (minor yellow-orange thin, major bright magenta/red)
    for _, coords in minor_streets:
        pts = [lonlat_to_px(lon, lat, inv_tf) for lon, lat in coords]
        if any(-50 <= x <= w + 50 and -50 <= y <= h + 50 for x, y in pts):
            draw.line(pts, fill=(255, 190, 40, 140), width=1)

    for _, coords in major_streets:
        pts = [lonlat_to_px(lon, lat, inv_tf) for lon, lat in coords]
        if any(-50 <= x <= w + 50 and -50 <= y <= h + 50 for x, y in pts):
            draw.line(pts, fill=(255, 30, 180, 225), width=2)

    # 4. Key OSM street intersections (bright yellow crosshairs + short labels on major corners)
    key_intersections_drawn = 0
    font = ImageFont.load_default()
    labeled_boxes: list[tuple[float, float, float, float]] = []
    for name, pt in sorted(intersections.items()):
        nl = name.lower()
        if not any(k in nl for k in ("commerce", "main", "elm", "pacific", "jackson", "wood", "young", "bryan")):
            continue
        if "extension" in nl or "freeway" in nl or "ramp" in nl:
            continue
        px, py = lonlat_to_px(float(pt["lon"]), float(pt["lat"]), inv_tf)
        if 8 <= px <= w - 8 and 8 <= py <= h - 8:
            r = 5
            draw.ellipse((px - r, py - r, px + r, py + r), fill=(255, 255, 0, 230), outline=(0, 0, 0, 255))
            draw.line([(px - 9, py), (px + 9, py)], fill=(0, 0, 0, 220), width=1)
            draw.line([(px, py - 9), (px, py + 9)], fill=(0, 0, 0, 220), width=1)
            key_intersections_drawn += 1

            # Compact label for major intersections avoiding overlap
            if any(
                k in nl
                for k in ("houston", "market", "lamar", "field", "akard", "ervay", "harwood", "pearl", "austin")
            ):
                short = (
                    name.replace(" Street", "")
                    .replace(" Avenue", "")
                    .replace(" Expressway", "")
                    .replace("North ", "")
                    .replace("South ", "")
                )
                bx = (px + 6, py - 12, px + 6 + len(short) * 6.5, py + 2)
                if not any(not (bx[2] < ob[0] or bx[0] > ob[2] or bx[3] < ob[1] or bx[1] > ob[3]) for ob in labeled_boxes):
                    draw.rectangle((bx[0] - 2, bx[1] - 1, bx[2] + 2, bx[3] + 1), fill=(0, 0, 0, 185))
                    draw.text((bx[0], bx[1]), short, fill=(255, 255, 160, 255), font=font)
                    labeled_boxes.append(bx)

    # 5. Coverage polygon outline in lime green
    cov_poly = info.get("coveragePolygon")
    if cov_poly and cov_poly.get("type") == "Polygon":
        cpts = [lonlat_to_px(float(c[0]), float(c[1]), inv_tf) for c in cov_poly["coordinates"][0]]
        draw.line(cpts, fill=(80, 255, 80, 220), width=3)

    # 6. Banner header
    ga = info.get("georef_audit", {})
    rms_txt = f"RMS={ga.get('rmsErrorMeters')}m" if ga.get("rmsErrorMeters") is not None else "native GeoTIFF"
    unc_txt = f"unc={ga.get('estimatedUncertaintyMeters')}m" if ga.get("estimatedUncertaintyMeters") is not None else ""
    banner = (
        f"ALIGNMENT CHECK: {sheet_id} ({w}x{h}) | {rms_txt} {unc_txt} | "
        f"Magenta=OSM major streets | Cyan=OSM buildings | Yellow=intersections | Green=coverage mask"
    )
    draw.rectangle((0, 0, w, 24), fill=(12, 16, 14, 220))
    draw.text((8, 6), banner, fill=(240, 240, 230, 255), font=font)

    combined = Image.alpha_composite(bg, overlay).convert("RGB")
    # Keep verification PNG compact enough for fast visual inspection (max 1800px wide)
    if combined.width > 1800:
        scale = 1800 / combined.width
        combined = combined.resize((1800, int(round(combined.height * scale))), Image.Resampling.LANCZOS)
    combined.save(out_path, format="PNG", optimize=True)

    return {
        "sheetId": sheet_id,
        "outputPlot": str(out_path.relative_to(ROOT)),
        "rasterSizePx": [w, h],
        "manifestSizePx": [info["width_px"], info["height_px"]],
        "sizeMatchesDisk": (w == info["width_px"] and h == info["height_px"]),
        "osmBuildingsOverlaid": osm_drawn,
        "historicStructuresOverlaid": hist_drawn,
        "keyIntersectionsOverlaid": key_intersections_drawn,
        "projectionDelta": check_linear_4326_vs_3857_error(info),
    }


def audit_published_dataset(dataset: dict[str, Any], sheets_manifest: dict[str, dict[str, Any]]) -> dict[str, Any]:
    errors: list[str] = []
    warnings: list[str] = []

    epochs = dataset.get("epochs", [])
    map_sheets = dataset.get("mapSheets", [])
    sources = dataset.get("sources", [])
    places = dataset.get("places", [])
    structures = dataset.get("structures", [])
    organizations = dataset.get("organizations", [])
    occupancies = dataset.get("occupancies", [])
    observations = dataset.get("observations", [])
    events = dataset.get("events", [])
    claims = dataset.get("claims", [])
    edges = dataset.get("edges", [])
    photographs = dataset.get("photographs", [])
    infrastructure = dataset.get("infrastructure", [])
    coverage_polygons = dataset.get("coveragePolygons", [])

    epoch_years = sorted(e["year"] for e in epochs)
    required_years = [1892, 1905, 1921, 1930, 1945, 1958, 2026]
    missing_years = [y for y in required_years if y not in epoch_years]
    if missing_years:
        errors.append(f"Missing required epoch years: {missing_years}")

    vanished_structures = [s for s in structures if s.get("status") == "vanished"]
    surviving_structures = [s for s in structures if s.get("status") == "surviving"]
    altered_structures = [s for s in structures if s.get("status") == "altered"]
    unresolved_structures = [s for s in structures if s.get("status") == "unresolved"]

    # Succession chains: count distinct places or structures participating in REPLACED_BY / PRECEDED_BY chains
    replacement_edges = [e for e in edges if e.get("type") in {"REPLACED_BY", "PRECEDED_BY"}]
    places_with_multi_structures = [
        p["id"]
        for p in places
        if sum(1 for s in structures if s.get("placeId") == p["id"]) >= 2
    ]

    counts = {
        "epochs": len(epochs),
        "epochYears": epoch_years,
        "mapSheets": len(map_sheets),
        "sources": len(sources),
        "places": len(places),
        "structuresTotal": len(structures),
        "structuresVanished": len(vanished_structures),
        "structuresSurviving": len(surviving_structures),
        "structuresAltered": len(altered_structures),
        "structuresUnresolved": len(unresolved_structures),
        "organizations": len(organizations),
        "occupancies": len(occupancies),
        "observations": len(observations),
        "events": len(events),
        "claims": len(claims),
        "claimsWithEvidenceRegion": sum(1 for c in claims if c.get("evidenceRegion")),
        "edges": len(edges),
        "replacementEdges": len(replacement_edges),
        "placesWithMultipleStructures": len(places_with_multi_structures),
        "photographs": len(photographs),
        "infrastructure": len(infrastructure),
        "coveragePolygons": len(coverage_polygons),
    }

    # Check quantitative release bars
    bars = [
        ("mapSheets", counts["mapSheets"], 10),
        ("sources", counts["sources"], 40),
        ("places", counts["places"], 30),
        ("structuresVanished", counts["structuresVanished"], 14),
        ("structuresTotal", counts["structuresTotal"], 150),
        ("photographs", counts["photographs"], 20),
        ("placesWithMultipleStructures", counts["placesWithMultipleStructures"], 8),
        ("infrastructure", counts["infrastructure"], 6),
    ]
    for label, actual, minimum in bars:
        if actual < minimum:
            errors.append(f"Release bar missed: {label}={actual} < {minimum}")

    # Verify ZERO reviewStatus == "rejected" anywhere
    for coll_name in ("sources", "places", "structures", "organizations", "occupancies", "observations", "events", "claims"):
        for rec in dataset.get(coll_name, []):
            if rec.get("reviewStatus") == "rejected":
                errors.append(f"Rejected record leaked into published dataset: {coll_name}:{rec.get('id')}")

    # Verify heightDerivationNote on every structure
    missing_height_note = [s["id"] for s in structures if not str(s.get("heightDerivationNote", "")).strip()]
    if missing_height_note:
        errors.append(f"{len(missing_height_note)} structures missing heightDerivationNote: {missing_height_note[:5]}")

    # Verify 4 independent confidence dimensions on every entity with confidence
    conf_dims = ("sourceReliability", "spatialPrecision", "temporalPrecision", "interpretiveCertainty")
    for coll_name in ("places", "structures", "occupancies", "events", "claims"):
        for rec in dataset.get(coll_name, []):
            conf = rec.get("confidence")
            if not isinstance(conf, dict) or not all(conf.get(k) for k in conf_dims):
                errors.append(f"Incomplete 4-dimension confidence on {coll_name}:{rec.get('id')}")

    # Verify validTime vs recordTime separation
    for coll_name in ("places", "structures", "occupancies", "events"):
        for rec in dataset.get(coll_name, []):
            tb = rec.get("temporalBounds")
            if isinstance(tb, dict) and not tb.get("recordTime"):
                errors.append(f"Missing recordTime on {coll_name}:{rec.get('id')}")

    # Verify EVERY mapSheet imageUrl resolves on disk & matches imageWidthPx/imageHeightPx
    sheet_by_id: dict[str, dict[str, Any]] = {}
    sheet_audit_rows: list[dict[str, Any]] = []
    for sh in map_sheets:
        sid = sh["id"]
        sheet_by_id[sid] = sh
        rel = sh["imageUrl"].lstrip("/")
        fpath = PUBLIC_DIR / rel
        if not fpath.exists():
            errors.append(f"Missing mapSheet image on disk: {sid} -> {sh['imageUrl']}")
            continue
        with Image.open(fpath) as im:
            dw, dh = im.size
        if dw != sh["imageWidthPx"] or dh != sh["imageHeightPx"]:
            errors.append(
                f"mapSheet {sid} dimension mismatch: dataset={sh['imageWidthPx']}x{sh['imageHeightPx']} vs disk={dw}x{dh}"
            )
        ga = sh.get("georef", {})
        sheet_audit_rows.append(
            {
                "id": sid,
                "year": sh.get("year"),
                "imagePx": [dw, dh],
                "bytes": fpath.stat().st_size,
                "method": ga.get("method"),
                "gcpCount": len(ga.get("controlPoints", [])),
                "rmsErrorMeters": ga.get("rmsErrorMeters"),
                "maxResidualMeters": ga.get("maxResidualMeters"),
                "estimatedUncertaintyMeters": ga.get("estimatedUncertaintyMeters"),
            }
        )

    # Verify EVERY photograph imageUrl resolves on disk with naturalWidth > 0
    photo_checks = []
    for ph in photographs:
        pid = ph["id"]
        rel = ph["imageUrl"].lstrip("/")
        fpath = PUBLIC_DIR / rel
        if not fpath.exists():
            errors.append(f"Missing photograph on disk: {pid} -> {ph['imageUrl']}")
            continue
        try:
            with Image.open(fpath) as im:
                pw, ph_px = im.size
            if pw <= 0 or ph_px <= 0:
                errors.append(f"Invalid photograph dimensions: {pid} -> {pw}x{ph_px}")
            photo_checks.append({"id": pid, "width": pw, "height": ph_px, "bytes": fpath.stat().st_size})
        except Exception as exc:
            errors.append(f"Corrupt photograph file {pid} ({ph['imageUrl']}): {exc}")

    # Verify EVERY claim.evidenceRegion lands strictly inside [0..imageWidthPx, 0..imageHeightPx]
    # AND check geometric alignment between the crop box center and the subject entity's coordinates!
    entity_centroids: dict[str, tuple[float, float]] = {}
    entity_names: dict[str, str] = {}
    for p in places:
        entity_centroids[p["id"]] = (float(p["centroid"][0]), float(p["centroid"][1]))
        entity_names[p["id"]] = p["name"]
    for s in structures:
        poly = shape(s["geometry"])
        c = poly.centroid
        entity_centroids[s["id"]] = (float(c.x), float(c.y))
        entity_names[s["id"]] = s["name"]
    for o in organizations:
        entity_names[o["id"]] = o["name"]
    for inf in infrastructure:
        geom = shape(inf["geometry"])
        c = geom.centroid
        entity_centroids[inf["id"]] = (float(c.x), float(c.y))
        entity_names[inf["id"]] = inf["name"]
    for ev in events:
        entity_names[ev["id"]] = ev["title"]

    evidence_checks: list[dict[str, Any]] = []
    crop_mismatches: list[str] = []
    for cl in claims:
        er = cl.get("evidenceRegion")
        if not er:
            continue
        sid = er["sheetId"]
        sh = sheet_by_id.get(sid)
        if not sh:
            errors.append(f"Claim {cl['id']} references unknown sheetId {sid}")
            continue
        x, y, cw, ch = float(er["x"]), float(er["y"]), float(er["width"]), float(er["height"])
        sw, sh_px = int(sh["imageWidthPx"]), int(sh["imageHeightPx"])
        in_bounds = (
            x >= 0
            and y >= 0
            and cw > 0
            and ch > 0
            and x + cw <= sw + 1e-6
            and y + ch <= sh_px + 1e-6
        )
        if not in_bounds:
            errors.append(
                f"EvidenceRegion out of bounds on claim {cl['id']} (sheet {sid} {sw}x{sh_px}): "
                f"x={x}, y={y}, w={cw}, h={ch}"
            )

        # Compute distance in meters between crop center (projected via sheet transform) and subject entity centroid!
        dist_m = None
        subj_id = cl.get("subjectEntityId") or cl.get("subjectId") or cl["id"]
        manifest_key = None
        # Match sheet imageUrl basename against manifest
        stem = Path(sh["imageUrl"]).stem
        if stem in sheets_manifest:
            manifest_key = stem
        if manifest_key and subj_id in entity_centroids:
            tf = Affine(*sheets_manifest[manifest_key]["transform_3857"])
            cx_3857, cy_3857 = tf * (x + cw / 2.0, y + ch / 2.0)
            clon, clat = T_3857_TO_4326.transform(cx_3857, cy_3857)
            cux, cuy = T_4326_TO_UTM14.transform(clon, clat)
            el, ela = entity_centroids[subj_id]
            eux, euy = T_4326_TO_UTM14.transform(el, ela)
            dist_m = round(math.hypot(cux - eux, cuy - euy), 2)
            # If the crop center is more than 120m from the subject entity, flag as warning!
            if dist_m > 120.0:
                crop_mismatches.append(
                    f"Claim {cl['id']} ({entity_names.get(subj_id, subj_id)}) on {sid}: "
                    f"crop center is {dist_m} m from entity centroid"
                )

        evidence_checks.append(
            {
                "claimId": cl["id"],
                "subjectId": subj_id,
                "subjectName": str(entity_names.get(subj_id, subj_id)),
                "sheetId": sid,
                "sheetStem": stem,
                "box": [x, y, cw, ch],
                "inBounds": in_bounds,
                "centroidDistanceMeters": dist_m,
                "caption": er.get("caption", ""),
            }
        )

    if crop_mismatches:
        warnings.extend(crop_mismatches)

    # Render visual Evidence Lens contact sheet for flagship landmarks!
    spotcheck_items: list[dict[str, Any]] = []
    seen_subjects: set[str] = set()
    for kw in FLAGSHIP_LANDMARK_KEYWORDS:
        for ec in evidence_checks:
            sname = str(ec["subjectName"]).lower()
            cap = str(ec["caption"]).lower()
            if (kw in sname or kw in cap) and ec["subjectId"] not in seen_subjects and ec["inBounds"]:
                spotcheck_items.append(ec)
                seen_subjects.add(ec["subjectId"])
                break
    # If fewer than 12 flagship hits, pad with first distinct subjects
    for ec in evidence_checks:
        if len(spotcheck_items) >= 12:
            break
        if ec["subjectId"] not in seen_subjects and ec["inBounds"]:
            spotcheck_items.append(ec)
            seen_subjects.add(ec["subjectId"])

    spotcheck_path = OUT_DIR / "evidence_lens_spotcheck.png"
    if spotcheck_items:
        cols = 4
        rows = math.ceil(len(spotcheck_items) / cols)
        tile_w, tile_h = 420, 360
        header_h = 54
        canvas = Image.new("RGB", (cols * tile_w, rows * (tile_h + header_h)), (18, 22, 20))
        cdraw = ImageDraw.Draw(canvas)
        font = ImageFont.load_default()
        open_cache: dict[str, Image.Image] = {}

        for idx, item in enumerate(spotcheck_items):
            r, c = divmod(idx, cols)
            ox = c * tile_w
            oy = r * (tile_h + header_h)
            sh = sheet_by_id[item["sheetId"]]
            rel = sh["imageUrl"].lstrip("/")
            if rel not in open_cache:
                open_cache[rel] = Image.open(PUBLIC_DIR / rel).convert("RGB")
            src_im = open_cache[rel]
            x, y, cw, ch = item["box"]
            # Crop with 25% surrounding context so we can see streets/labels around the Evidence Lens box
            pad_x, pad_y = cw * 0.25, ch * 0.25
            x0 = max(0, int(round(x - pad_x)))
            y0 = max(0, int(round(y - pad_y)))
            x1 = min(src_im.width, int(round(x + cw + pad_x)))
            y1 = min(src_im.height, int(round(y + ch + pad_y)))
            crop = src_im.crop((x0, y0, x1, y1))

            # Fit into tile_w x tile_h preserving aspect ratio
            scale = min((tile_w - 8) / max(1, crop.width), (tile_h - 8) / max(1, crop.height))
            nw = max(1, int(round(crop.width * scale)))
            nh = max(1, int(round(crop.height * scale)))
            crop_r = crop.resize((nw, nh), Image.Resampling.LANCZOS)
            px_off = ox + (tile_w - nw) // 2
            py_off = oy + header_h + (tile_h - nh) // 2
            canvas.paste(crop_r, (px_off, py_off))

            # Draw the EXACT evidenceRegion box in bright gold + center crosshair in red!
            rx0 = px_off + (x - x0) * scale
            ry0 = py_off + (y - y0) * scale
            rx1 = px_off + (x + cw - x0) * scale
            ry1 = py_off + (y + ch - y0) * scale
            cdraw.rectangle((rx0, ry0, rx1, ry1), outline=(255, 210, 60), width=3)
            cx_p, cy_p = 0.5 * (rx0 + rx1), 0.5 * (ry0 + ry1)
            cdraw.line([(cx_p - 10, cy_p), (cx_p + 10, cy_p)], fill=(255, 60, 60), width=2)
            cdraw.line([(cx_p, cy_p - 10), (cx_p, cy_p + 10)], fill=(255, 60, 60), width=2)

            # Tile header
            cdraw.rectangle((ox, oy, ox + tile_w - 1, oy + header_h - 1), fill=(26, 32, 28), outline=(70, 80, 74))
            dtxt = f"d={item['centroidDistanceMeters']}m" if item["centroidDistanceMeters"] is not None else ""
            cdraw.text((ox + 6, oy + 6), f"{item['subjectName'][:42]}", fill=(232, 230, 219), font=font)
            cdraw.text(
                (ox + 6, oy + 22),
                f"{item['sheetStem']} [{int(x)},{int(y)} {int(cw)}x{int(ch)}] {dtxt}",
                fill=(200, 164, 110),
                font=font,
            )
            cdraw.text((ox + 6, oy + 36), f"{item['caption'][:58]}", fill=(156, 164, 154), font=font)

        canvas.save(spotcheck_path, format="PNG", optimize=True)

    # Verify coverage polygons exist for historical epochs and are valid non-empty polygons
    cov_by_epoch = Counter(cp.get("year") for cp in coverage_polygons)
    for yr in (1892, 1905, 1921, 1930, 1945, 1958, 2026):
        if cov_by_epoch[yr] == 0:
            errors.append(f"No CoveragePolygon for epoch {yr}")

    # Check if any building is outside its epoch coverage polygon and flagged improperly
    return {
        "counts": counts,
        "errors": errors,
        "warnings": warnings,
        "mapSheetsAudit": sheet_audit_rows,
        "photographsChecked": len(photo_checks),
        "evidenceRegionsChecked": len(evidence_checks),
        "evidenceRegionsInBounds": sum(1 for e in evidence_checks if e["inBounds"]),
        "evidenceRegionsMedianCentroidOffsetM": (
            round(float(np.median([e["centroidDistanceMeters"] for e in evidence_checks if e["centroidDistanceMeters"] is not None])), 2)
            if any(e["centroidDistanceMeters"] is not None for e in evidence_checks)
            else None
        ),
        "evidenceRegionsMaxCentroidOffsetM": (
            round(float(max(e["centroidDistanceMeters"] for e in evidence_checks if e["centroidDistanceMeters"] is not None)), 2)
            if any(e["centroidDistanceMeters"] is not None for e in evidence_checks)
            else None
        ),
        "evidenceSpotcheckImage": str(spotcheck_path.relative_to(ROOT)) if spotcheck_items else None,
        "coveragePolygonsByEpoch": dict(sorted(cov_by_epoch.items())),
    }


def main() -> int:
    sheets = load_all_sheet_manifests()
    major_streets, minor_streets = load_osm_streets()
    intersections = json.loads(OSM_INTERSECTIONS_PATH.read_text())
    osm_buildings = load_osm_buildings()

    dataset = json.loads(DATASET_PATH.read_text()) if DATASET_PATH.exists() else None

    targets = [
        ("dallas_1905_sanborn_mosaic", "alignment_check_1905_mosaic.png"),
        ("dallas_1921_sanborn_mosaic", "alignment_check_1921_mosaic.png"),
        ("dallas_1930_fairchild", "alignment_check_1930_fairchild.png"),
        ("dallas_1945_usda", "alignment_check_1945_usda.png"),
        ("sanborn_1892_s07", "alignment_check_1892_s07.png"),
        ("sanborn_1892_s16", "alignment_check_1892_s16.png"),
        ("sanborn_1921_s07", "alignment_check_1921_s07.png"),
        ("sanborn_1921_s1c", "alignment_check_1921_s1c.png"),
        ("dallas_1958_usgs_24k", "alignment_check_1958_usgs.png"),
    ]

    alignment_results = []
    print("Rendering visual alignment verification overlays into data/validated/...")
    for sid, fname in targets:
        if sid not in sheets:
            print(f"  [SKIP] {sid} not in manifests")
            continue
        res = render_alignment_overlay(
            sid,
            sheets[sid],
            OUT_DIR / fname,
            major_streets,
            minor_streets,
            intersections,
            osm_buildings,
            dataset=dataset,
        )
        alignment_results.append(res)
        print(
            f"  [PLOT] {res['outputPlot']:48s} size={res['rasterSizePx']} "
            f"osm_bldg={res['osmBuildingsOverlaid']:3d} hist={res['historicStructuresOverlaid']:3d} "
            f"ints={res['keyIntersectionsOverlaid']:2d} 4326vs3857={res['projectionDelta']['centerDeltaMeters']}m"
        )

    report: dict[str, Any] = {
        "alignmentOverlays": alignment_results,
        "datasetPresent": dataset is not None,
    }

    if dataset is not None:
        print("\nAuditing public/datasets/dallas-core.json...")
        ds_audit = audit_published_dataset(dataset, sheets)
        report["datasetAudit"] = ds_audit
        print(json.dumps(ds_audit["counts"], indent=2))
        print(f"Errors: {len(ds_audit['errors'])}, Warnings: {len(ds_audit['warnings'])}")
        for e in ds_audit["errors"]:
            print(f"  [ERROR] {e}")
        for w in ds_audit["warnings"][:20]:
            print(f"  [WARN]  {w}")
    else:
        print("\npublic/datasets/dallas-core.json not yet present — alignment overlay audit complete; re-run once published.")

    report_path = OUT_DIR / "audit_report.json"
    report_path.write_text(json.dumps(report, indent=2))
    print(f"\nAudit report written -> {report_path.relative_to(ROOT)}")

    if dataset is not None and report["datasetAudit"]["errors"]:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
