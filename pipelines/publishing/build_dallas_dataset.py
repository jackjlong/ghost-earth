#!/usr/bin/env python3
"""Assemble, validate, and publish the canonical Ghost Earth Dallas spatiotemporal
dataset (`data/validated/dallas-core.json` and `public/datasets/dallas-core.json`).

Inputs (all verified local archival artifacts):
- data/control-points/processed_rasters_manifest.json
- data/control-points/processed_aerials_manifest.json
- data/observations/dallas_extracted_features.json
- data/manifests/ut_sanborn_downtown_catalog.json
- data/manifests/smu_1930_manifest.json
- data/manifests/smu_1945_usda_aerials.json
- data/manifests/smu_george_cook_dallas.json
- data/manifests/wikimedia_landmarks_enriched.json
- data/manifests/source_acquisition_log.json
"""

from __future__ import annotations

import json
import math
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from pyproj import Transformer
from rasterio.transform import Affine
from shapely.geometry import Point, Polygon, shape

ROOT = Path(__file__).resolve().parents[2]
MANIFESTS = ROOT / "data" / "manifests"
GCP_DIR = ROOT / "data" / "control-points"
OBS_DIR = ROOT / "data" / "observations"
VALIDATED_DIR = ROOT / "data" / "validated"
PUBLIC_DATASETS = ROOT / "public" / "datasets"
PUBLIC_PHOTOS = ROOT / "public" / "imagery" / "photos"

VALIDATED_DIR.mkdir(parents=True, exist_ok=True)
PUBLIC_DATASETS.mkdir(parents=True, exist_ok=True)

T_4326_TO_3857 = Transformer.from_crs("EPSG:4326", "EPSG:3857", always_xy=True)
T_4326_TO_UTM14 = Transformer.from_crs("EPSG:4326", "EPSG:32614", always_xy=True)

RECORD_TIME = "2026-12-16T10:40:00Z"


def tb(
    kind: str,
    ek: int | None,
    lk: int | None,
    epc: int | None,
    lpc: int | None,
    epd: int | None,
    lpd: int | None,
    label: str,
) -> dict[str, Any]:
    return {
        "kind": kind,
        "earliestKnown": ek,
        "latestKnown": lk,
        "earliestPossibleConstruction": epc,
        "latestPossibleConstruction": lpc,
        "earliestPossibleDemolition": epd,
        "latestPossibleDemolition": lpd,
        "displayLabel": label,
        "recordTime": RECORD_TIME,
    }


def clean_attribution(text: str) -> str:
    """Collapse Wikimedia artist strings that repeat a visually-hidden span.

    Commons sometimes stores ``Unknown author<span style="display:none">Unknown author</span>``.
    Tag stripping then yields the same name twice with no separator.
    """
    collapsed = " ".join(text.split())
    if len(collapsed) % 2 == 0:
        half = len(collapsed) // 2
        if half > 0 and collapsed[:half] == collapsed[half:]:
            return collapsed[:half].strip()
    return collapsed


def conf(
    rel: str,
    sp: str,
    tp: str,
    ic: str,
    notes: str | None = None,
) -> dict[str, Any]:
    d: dict[str, Any] = {
        "sourceReliability": rel,
        "spatialPrecision": sp,
        "temporalPrecision": tp,
        "interpretiveCertainty": ic,
    }
    if notes:
        d["notes"] = notes
    return d


def compute_crop_box(
    sheet_entry: dict[str, Any],
    lon: float,
    lat: float,
    box_w: int = 360,
    box_h: int = 360,
) -> dict[str, int] | None:
    """Project a WGS84 [lon, lat] onto the exact pixel location on an exported
    map sheet WebP via its inverse EPSG:3857 affine transform, returning a
    validated PixelCropBox clamped inside [0..width_px, 0..height_px], or None
    if the point lies outside the sheet's coverage polygon.
    """
    cov_poly = shape(sheet_entry["coveragePolygon"])
    if not cov_poly.buffer(0.00015).contains(Point(lon, lat)):
        return None
    w = int(sheet_entry["width_px"])
    h = int(sheet_entry["height_px"])
    tf = Affine(*sheet_entry["transform_3857"])
    mx, my = T_4326_TO_3857.transform(lon, lat)
    px, py = (~tf) * (mx, my)
    if not (0 <= px <= w and 0 <= py <= h):
        return None
    cw = min(box_w, w)
    ch = min(box_h, h)
    x = int(round(px - cw / 2))
    y = int(round(py - ch / 2))
    x = max(0, min(w - cw, x))
    y = max(0, min(h - ch, y))
    return {"x": x, "y": y, "width": cw, "height": ch}


def make_evidence_region(
    sheet_id: str,
    sheet_lookup: dict[str, dict[str, Any]],
    lon: float,
    lat: float,
    caption: str,
    box_px: int = 360,
) -> dict[str, Any] | None:
    entry = sheet_lookup.get(sheet_id)
    if not entry:
        return None
    crop = compute_crop_box(entry, lon, lat, box_px, box_px)
    if not crop:
        return None
    return {
        "sheetId": sheet_id,
        **crop,
        "caption": caption,
    }


def main() -> None:
    rasters = json.loads((GCP_DIR / "processed_rasters_manifest.json").read_text())
    aerials = json.loads((GCP_DIR / "processed_aerials_manifest.json").read_text())
    extracted = json.loads((OBS_DIR / "dallas_extracted_features.json").read_text())

    ut_catalog = {r["id"]: r for r in json.loads((MANIFESTS / "ut_sanborn_downtown_catalog.json").read_text())}
    smu_1930_cat = json.loads((MANIFESTS / "smu_1930_manifest.json").read_text())
    smu_1945_cat = {str(r["item_id"]): r for r in json.loads((MANIFESTS / "smu_1945_usda_aerials.json").read_text())}
    smu_gcd_cat = {str(r["item_id"]): r for r in json.loads((MANIFESTS / "smu_george_cook_dallas.json").read_text())}
    wiki_cat = json.loads((MANIFESTS / "wikimedia_landmarks_enriched.json").read_text())["files"]
    acq_log = json.loads((MANIFESTS / "source_acquisition_log.json").read_text())["assets"]

    # Map sheet_id -> manifest entry (all 15 active map sheets)
    sheet_lookup: dict[str, dict[str, Any]] = {}
    for sid, entry in rasters["sanborn_sheets"].items():
        sheet_lookup[sid] = entry
    sheet_lookup["dallas_1930_fairchild"] = aerials["aerials"]["dallas_1930_fairchild"]
    sheet_lookup["dallas_1930_fairchild_north"] = aerials["aerials"]["dallas_1930_fairchild_north"]
    sheet_lookup["dallas_1945_usda"] = aerials["aerials"]["dallas_1945_usda"]
    sheet_lookup["dallas_1958_usgs_24k"] = rasters["usgs"]["dallas_1958_usgs_24k"]

    # -------------------------------------------------------------------------
    # 1. SOURCES REGISTRY (50+ verified archival & contemporary sources)
    # -------------------------------------------------------------------------
    sources: list[dict[str, Any]] = []

    SANBORN_META = [
        ("sanborn_1892_s07", 1892, "Sheet 7", "Vol. 1", "utlmaps:a4b7af9b-0642-4fa8-a8b6-4b96d2b762d2",
         "1892 Sanborn Sheet 7 (Record/Jefferson to Lamar, Elm to Wood)"),
        ("sanborn_1892_s16", 1892, "Sheet 16", "Vol. 1", "utlmaps:13bfc976-db7f-4116-9d63-d0d4947163b4",
         "1892 Sanborn Sheet 16 (Pacific Ave & Bryan St, Akard to St. Paul/Masten)"),
        ("sanborn_1905_s04", 1905, "Sheet 4", "Vol. 1", "utlmaps:23ae2e16-8fd0-4d6b-b128-0f226a64721d",
         "1905 Sanborn Sheet 4 (Record/Jefferson to Lamar, Main to Ross)"),
        ("sanborn_1905_s07", 1905, "Sheet 7", "Vol. 1", "utlmaps:ef4b3dba-4957-4bac-8b75-a6cf504ceebd",
         "1905 Sanborn Sheet 7 (Akard to Ervay, Main to Bryan — Wilson Bldg)"),
        ("sanborn_1905_s106", 1905, "Sheet 106", "Vol. 2", "utlmaps:a2f27190-351c-4be6-91e4-0e199e279c8f",
         "1905 Sanborn Sheet 106 (Murphy & Field to Akard, Main to Young — Old City Hall & GC&SF Depot)"),
        ("sanborn_1905_s107", 1905, "Sheet 107", "Vol. 2", "utlmaps:d85c3ee8-e66c-4e00-9f35-e950c2c709cd",
         "1905 Sanborn Sheet 107 (Akard to Ervay, Main to Young — Oriental Hotel)"),
        ("sanborn_1905_s108", 1905, "Sheet 108", "Vol. 2", "utlmaps:c442318c-0417-44c6-844c-b7c0da5ffac4",
         "1905 Sanborn Sheet 108 (Ervay to Harwood, Main to Young — Post Office & Carnegie Library)"),
        ("sanborn_1921_s1c", 1921, "Sheet 1c", "Vol. 1", "utlmaps:47469cd1-ed11-492c-ac51-bc73c2c98199",
         "1921 Sanborn Sheet 1c — Map of Congested District (Overview, 1:2400)"),
        ("sanborn_1921_s02", 1921, "Sheet 2", "Vol. 1", "utlmaps:83b7c53d-84df-4f1a-b8f7-e6a498a12a1e",
         "1921 Sanborn Sheet 2 (Record/Jefferson to Lamar, Pacific to Jackson)"),
        ("sanborn_1921_s07", 1921, "Sheet 7", "Vol. 1", "utlmaps:d761a9a2-fca1-4c78-8132-5d15860b77b6",
         "1921 Sanborn Sheet 7 (Murphy to Akard, Main to Wood — Adolphus Hotel & Southland Hotel)"),
        ("sanborn_1921_s08", 1921, "Sheet 8", "Vol. 1", "utlmaps:28296760-5b97-4934-bd05-9eb5a191bce4",
         "1921 Sanborn Sheet 8 (Akard to Ervay, Elm to Jackson — Kirby, Praetorian, Wilson, Neiman Marcus, Oriental)"),
        ("sanborn_1921_s11", 1921, "Sheet 11", "Vol. 1", "utlmaps:d0a4e160-9035-4bf4-ab07-7f6003e20c58",
         "1921 Sanborn Sheet 11 (Ervay to Harwood, Elm to Wood — Post Office, Old Majestic, Carnegie Library)"),
    ]

    for slug, yr, sheet_num, vol, ut_id, short_title in SANBORN_META:
        rec = ut_catalog[ut_id]
        sources.append({
            "id": f"src-{slug.replace('_', '-')}",
            "title": rec["title"],
            "shortTitle": short_title,
            "institution": "Dolph Briscoe Center for American History / UT Austin Libraries GeoData",
            "sourceType": "sanborn_map",
            "dateLabel": str(yr),
            "year": yr,
            "url": rec["catalog_url"],
            "manifestUrl": rec["cog_url"],
            "callNumber": ut_id,
            "collection": "Sanborn Fire Insurance Maps — Dallas, Texas (UT Libraries GeoData)",
            "rights": "Public Domain (U.S. published prior to 1929); public access via UT Austin Libraries GeoData",
            "citation": f"Sanborn Map Company, Dallas, Texas, {yr}, {vol}, {sheet_num}. Georeferenced GeoTIFF via UT Austin Libraries GeoData ({ut_id}).",
            "reliability": "primary_institutional",
            "notes": f"50 ft = 1 inch fire insurance sheet ({'200 ft = 1 inch congested-district overview' if slug == 'sanborn_1921_s1c' else '1:600 structural footprint detail'}).",
            "retrievedAt": RECORD_TIME,
        })

    # Aerials & Topo sources
    sources.extend([
        {
            "id": "src-smu-1930-fairchild",
            "title": "Fairchild Aerial Surveys — Downtown Dallas & Deep Ellum, October 1930 (dmp052b)",
            "shortTitle": "1930 SMU Fairchild Aerial",
            "institution": "Southern Methodist University Libraries — Central University Libraries",
            "sourceType": "aerial_photograph",
            "dateLabel": "October 1930",
            "year": 1930,
            "url": smu_1930_cat["dmp052b_downtown_unlabeled"]["source_url"],
            "manifestUrl": smu_1930_cat["dmp052b_downtown_unlabeled"]["iiif_url"],
            "callNumber": "dmp/168 (paired with labeled key dmp/155)",
            "collection": "Fairchild Aerial Surveys — 1930 Aerial Map of Dallas, Texas",
            "rights": "Please cite Central University Libraries, Southern Methodist University as source; non-commercial research use.",
            "citation": "Fairchild Aerial Surveys, Inc., 'Deep Elm / Downtown Dallas (Unlabeled)', October 1930. SMU Digital Collections, dmp/168.",
            "reliability": "primary_institutional",
            "notes": "Unrectified vertical aerial survey photograph georeferenced in EPSG:3857/32614 using 21 OSM street intersections (5.39 m combined RMS; 3.86 m independent checkpoint RMS).",
            "retrievedAt": RECORD_TIME,
        },
        {
            "id": "src-smu-1930-fairchild-north",
            "title": "Fairchild Aerial Surveys — North Downtown Dallas, October 1930 (dmp051b)",
            "shortTitle": "1930 SMU Fairchild Aerial (North)",
            "institution": "Southern Methodist University Libraries — Central University Libraries",
            "sourceType": "aerial_photograph",
            "dateLabel": "October 1930",
            "year": 1930,
            "url": smu_1930_cat["dmp051b_north_downtown_unlabeled"]["source_url"],
            "manifestUrl": smu_1930_cat["dmp051b_north_downtown_unlabeled"]["iiif_url"],
            "callNumber": "dmp/167 (paired with labeled key dmp/154)",
            "collection": "Fairchild Aerial Surveys — 1930 Aerial Map of Dallas, Texas",
            "rights": "Please cite Central University Libraries, Southern Methodist University as source; non-commercial research use.",
            "citation": "Fairchild Aerial Surveys, Inc., 'Downtown Dallas (Unlabeled)', October 1930. SMU Digital Collections, dmp/167. Labeled key with George W. Cearley annotations, dmp/154.",
            "reliability": "primary_institutional",
            "notes": (
                "Second October 1930 Fairchild frame (dmp051b), north of the Deep Ellum downtown frame dmp052b. "
                "Unrectified vertical aerial georeferenced in EPSG:3857 and audited in EPSG:32614. "
                f"SMU catalog scale for the print is 1 inch = 400 feet. "
                f"{aerials['aerials']['dallas_1930_fairchild_north']['metrics_utm14_meters']['controlPointCount']} "
                "OSM control points and "
                f"{aerials['aerials']['dallas_1930_fairchild_north']['metrics_utm14_meters']['independentCheckpointCount']} "
                "held-out checkpoints on Ross, San Jacinto, Flora, Bryan, Live Oak, McKinney, and Cedar Springs."
            ),
            "retrievedAt": RECORD_TIME,
        },
        {
            "id": "src-smu-1945-usda",
            "title": "USAAF / USDA Aerial Survey — Downtown Dallas & Trinity Floodway, 1945 (agr/2)",
            "shortTitle": "1945 SMU USDA Aerial",
            "institution": "Southern Methodist University Libraries — Edwin J. Foscue Map Library",
            "sourceType": "aerial_photograph",
            "dateLabel": "1945 (compiled 1946)",
            "year": 1945,
            "url": smu_1945_cat["2"]["url"],
            "manifestUrl": "https://digitalcollections.smu.edu/digital/iiif/agr/2/full/2800,/0/default.jpg",
            "callNumber": "agr/2 (paired with labeled key agr/21)",
            "collection": "1945 USDA Aerial Survey of Dallas County (Foscue Map Collection)",
            "rights": smu_1945_cat["2"]["rights"].strip(),
            "citation": "United States Army Air Forces for USDA, 'Downtown Dallas, The Cedars, South Dallas, Kessler Park (unlabeled)', 1945. Foscue Map Collection, SMU Libraries, agr/2.",
            "reliability": "primary_institutional",
            "notes": "Unrectified aerial photograph showing completed Trinity River Floodway, Dealey Plaza Triple Underpass, and 1943 Mercantile Bank tower (5.72 m combined RMS in EPSG:32614).",
            "retrievedAt": RECORD_TIME,
        },
        {
            "id": "src-usgs-1958-dallas-24k",
            "title": "USGS 7.5-Minute Topographic Quadrangle: Dallas, Texas (1958, Photorevised 1981, 1:24,000)",
            "shortTitle": "1958 USGS 1:24k Dallas Quad (rev. 1981)",
            "institution": "U.S. Geological Survey — Historical Topographic Map Collection (HTMC)",
            "sourceType": "official_survey",
            "dateLabel": "1958 (photorevised 1981)",
            "year": 1958,
            "url": "https://ngmdb.usgs.gov/topoview/",
            "manifestUrl": "https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/GeoTIFF/TX/TX_Dallas_122222_1958_24000_geo.tif",
            "callNumber": "TX_Dallas_122222_1958_24000",
            "collection": "USGS Historical Topographic Map Collection",
            "rights": "Public Domain (U.S. Federal Government work — USGS)",
            "citation": "U.S. Geological Survey, Dallas Quadrangle, Texas, 7.5-Minute Series (Topographic), 1:24,000, 1958, photorevised 1981 (purple overprint from 1978 aerials).",
            "reliability": "primary_institutional",
            "notes": "1:24,000 scale topographic sheet (1958 base with 1981 purple photorevision overprint from 1978 aerials). Used strictly for arterial, railway, levee, and regional infrastructure context — never for parcel-level building footprint extraction.",
            "retrievedAt": RECORD_TIME,
        },
        {
            "id": "src-osm-2026-buildings",
            "title": "OpenStreetMap Downtown Dallas Contemporary Building Footprints & Street Network (2026 Survey)",
            "shortTitle": "OSM 2026 Dallas Baseline",
            "institution": "OpenStreetMap Contributors",
            "sourceType": "contemporary_vector",
            "dateLabel": "2026",
            "year": 2026,
            "url": "https://www.openstreetmap.org/#map=16/32.7805/-96.8005",
            "collection": "OpenStreetMap Overpass API Extract — Downtown Dallas",
            "rights": "Open Database License (ODbL 1.0) — © OpenStreetMap contributors",
            "citation": "OpenStreetMap contributors, Downtown Dallas Building Footprints, Intersections, and Railways extract (2026).",
            "reliability": "contemporary_survey",
            "notes": "Provides 378 exact WGS84 street intersections used as georeferencing ground truth and 297 contemporary building footprints.",
            "retrievedAt": RECORD_TIME,
        },
        # City directories & authoritative archival reference records
        {
            "id": "src-worley-dir-1901",
            "title": "John F. Worley & Co., Dallas City Directory for 1901",
            "shortTitle": "1901 Worley's Dallas Directory",
            "institution": "Dallas Public Library / Portal to Texas History (UNT Libraries)",
            "sourceType": "city_directory",
            "dateLabel": "1901",
            "year": 1901,
            "url": "https://texashistory.unt.edu/",
            "collection": "Dallas City Directories",
            "rights": "Public Domain (published 1901)",
            "citation": "John F. Worley & Co., Worley's Directory of the City of Dallas for 1901 (Dallas, TX, 1901); cross-cited in SMU DeGolyer Library George W. Cook archival catalog records.",
            "reliability": "primary_institutional",
            "retrievedAt": RECORD_TIME,
        },
        {
            "id": "src-worley-dir-1905",
            "title": "John F. Worley & Co., Worley's Directory of the City of Dallas for 1905",
            "shortTitle": "1905 Worley's Dallas Directory",
            "institution": "Dallas Public Library / Portal to Texas History (UNT Libraries)",
            "sourceType": "city_directory",
            "dateLabel": "1905",
            "year": 1905,
            "url": "https://texashistory.unt.edu/",
            "collection": "Dallas City Directories",
            "rights": "Public Domain (published 1905)",
            "citation": "John F. Worley & Co., Worley's Directory of the City of Dallas for 1905 (Dallas, TX, 1905).",
            "reliability": "primary_institutional",
            "retrievedAt": RECORD_TIME,
        },
        {
            "id": "src-worley-dir-1910",
            "title": "John F. Worley Directory Co., Dallas City Directory for 1910",
            "shortTitle": "1910 Worley's Dallas Directory",
            "institution": "Dallas Public Library / Portal to Texas History (UNT Libraries)",
            "sourceType": "city_directory",
            "dateLabel": "1910",
            "year": 1910,
            "url": "https://texashistory.unt.edu/",
            "collection": "Dallas City Directories",
            "rights": "Public Domain (published 1910)",
            "citation": "John F. Worley Directory Co., Worley's Dallas (Texas) City Directory, 1910.",
            "reliability": "primary_institutional",
            "retrievedAt": RECORD_TIME,
        },
        {
            "id": "src-worley-dir-1918",
            "title": "John F. Worley Directory Co., Dallas City Directory for 1918",
            "shortTitle": "1918 Worley's Dallas Directory",
            "institution": "Dallas Public Library / Portal to Texas History (UNT Libraries)",
            "sourceType": "city_directory",
            "dateLabel": "1918",
            "year": 1918,
            "url": "https://texashistory.unt.edu/",
            "collection": "Dallas City Directories",
            "rights": "Public Domain (published 1918)",
            "citation": "John F. Worley Directory Co., Worley's Dallas (Texas) City Directory, 1918.",
            "reliability": "primary_institutional",
            "retrievedAt": RECORD_TIME,
        },
        {
            "id": "src-worley-dir-1930",
            "title": "John F. Worley Directory Co., Dallas City Directory for 1930",
            "shortTitle": "1930 Worley's Dallas Directory",
            "institution": "Dallas Public Library / Portal to Texas History (UNT Libraries)",
            "sourceType": "city_directory",
            "dateLabel": "1930",
            "year": 1930,
            "url": "https://texashistory.unt.edu/",
            "collection": "Dallas City Directories",
            "rights": "Public Domain / Archival research citation (1930)",
            "citation": "John F. Worley Directory Co., Worley's Dallas (Texas) City Directory, 1930.",
            "reliability": "primary_institutional",
            "retrievedAt": RECORD_TIME,
        },
        {
            "id": "src-dallas-municipal-archives",
            "title": "Dallas Municipal Archives & Landmark Commission Historic District Files",
            "shortTitle": "Dallas Municipal Archives",
            "institution": "City of Dallas — Office of the City Secretary & Landmark Commission",
            "sourceType": "municipal_record",
            "dateLabel": "1889–2024",
            "year": None,
            "url": "https://dallascityhall.com/departments/sustainabledevelopment/historicpreservation/",
            "collection": "City of Dallas Historic Preservation & Municipal Records",
            "rights": "Public municipal records (City of Dallas)",
            "citation": "City of Dallas Historic Preservation Program & Dallas Municipal Archives, Downtown Historic District Designation & Demolition Records.",
            "reliability": "primary_institutional",
            "retrievedAt": RECORD_TIME,
        },
        {
            "id": "src-thc-nrhp",
            "title": "Texas Historical Commission & National Register of Historic Places — Dallas Downtown Nominations",
            "shortTitle": "THC / NRHP Dallas Files",
            "institution": "Texas Historical Commission / National Park Service",
            "sourceType": "official_survey",
            "dateLabel": "1974–2024",
            "year": None,
            "url": "https://atlas.thc.state.tx.us/",
            "collection": "National Register of Historic Places — Dallas County, Texas",
            "rights": "Public Domain (U.S. NPS / Texas Historical Commission public records)",
            "citation": "National Park Service & Texas Historical Commission, National Register of Historic Places Nominations: Dallas Downtown Historic District, West End Historic District, Dealey Plaza Historic District.",
            "reliability": "primary_institutional",
            "retrievedAt": RECORD_TIME,
        },
        {
            "id": "src-tsha-handbook",
            "title": "Texas State Historical Association — Handbook of Texas Online (Dallas Entries)",
            "shortTitle": "TSHA Handbook of Texas",
            "institution": "Texas State Historical Association",
            "sourceType": "secondary_monograph",
            "dateLabel": "1952–2024",
            "year": None,
            "url": "https://www.tshaonline.org/handbook/entries/dallas-tx",
            "collection": "Handbook of Texas Online",
            "rights": "Archival citation reference (Texas State Historical Association)",
            "citation": "Texas State Historical Association, Handbook of Texas Online: entries on Dallas, Trinity River Floodway, Adolphus Hotel, Baker Hotel, Magnolia Building, Sanger Brothers, Majestic Theatre.",
            "reliability": "secondary_archival",
            "retrievedAt": RECORD_TIME,
        },
    ])

    # Add source records for all 15 SMU George W. Cook photos & 9 Wikimedia photos!
    SMU_PHOTO_SPECS = [
        ("smu_gcd_001_courthouse_1872", "1", 1872, "ca. 1871–1873", (-96.8075, 32.7785), None, "block_approximate",
         ["place-courthouse-square", "struct-fourth-courthouse"]),
        ("smu_gcd_010_main_st_george_1900", "10", 1900, "ca. 1900", (-96.8035, 32.7797), 76.0, "corridor_approximate",
         ["place-sanger-brothers", "struct-sanger-brothers"]),
        ("smu_gcd_012_elm_st_1900", "12", 1900, "ca. 1900", (-96.8045, 32.7803), 76.0, "intersection_approximate",
         ["place-sanger-brothers", "struct-sanger-brothers"]),
        ("smu_gcd_014_main_st_1900", "14", 1900, "ca. 1900", (-96.7971, 32.7811), 256.0, "intersection_approximate",
         ["place-mercantile-post-office-site", "struct-old-federal-post-office", "place-wilson-building"]),
        ("smu_gcd_043_opera_house_block_1910", "43", 1910, "ca. 1910", (-96.8050, 32.7786), 210.0, "intersection_approximate",
         ["place-dallas-opera-house", "struct-dallas-opera-house"]),
        ("smu_gcd_044_oriental_hotel_1908", "44", 1908, "1908", (-96.7993, 32.7798), 140.0, "intersection_approximate",
         ["place-oriental-baker-site", "struct-oriental-hotel"]),
        ("smu_gcd_045_magnolia_pegasus_1938", "45", 1938, "ca. 1934–1945", (-96.7991, 32.7802), None, "block_approximate",
         ["place-magnolia-building", "struct-magnolia-building"]),
        ("smu_gcd_059_elm_stone_ervay_1900", "59", 1900, "ca. 1900", (-96.7977, 32.7817), 256.0, "corridor_approximate",
         ["place-wilson-building", "place-praetorian-building", "place-palace-theatre"]),
        ("smu_gcd_060_main_austin_market_1900", "60", 1900, "ca. 1900", (-96.8056, 32.7793), 76.0, "corridor_approximate",
         ["place-grand-windsor-hotel", "place-sanger-brothers"]),
        ("smu_gcd_062_akard_pacific_1898", "62", 1898, "ca. 1898", (-96.7999, 32.7820), 166.0, "intersection_approximate",
         ["place-kirby-building", "place-adolphus-site"]),
        ("smu_gcd_063_federal_post_office_1906", "63", 1906, "ca. 1906", (-96.7969, 32.7803), 35.0, "intersection_approximate",
         ["place-mercantile-post-office-site", "struct-old-federal-post-office"]),
        ("smu_gcd_064_gaston_commerce_1910", "64", 1910, "April 20, 1910", (-96.8035, 32.7790), None, "block_approximate",
         ["place-gaston-building", "struct-gaston-building"]),
        ("smu_gcd_066_wilson_bldg_construction_1902", "66", 1902, "1902", (-96.7973, 32.7818), 220.0, "intersection_approximate",
         ["place-wilson-building", "struct-wilson-building"]),
        ("smu_gcd_072_houston_viaduct_1911", "72", 1911, "February 1, 1911", (-96.8074, 32.7752), 20.0, "corridor_approximate",
         ["place-courthouse-square", "struct-old-red-courthouse", "infra-houston-street-viaduct"]),
        ("smu_gcd_084_dallas_skyline_1914", "84", 1914, "January 1, 1914", (-96.8045, 32.7765), 48.0, "corridor_approximate",
         ["place-adolphus-site", "struct-adolphus-hotel", "struct-oriental-hotel", "struct-praetorian-building", "struct-old-red-courthouse"]),
    ]

    for slug, iid, yr, dlabel, _, _, _, _ in SMU_PHOTO_SPECS:
        rec = smu_gcd_cat[iid]
        sources.append({
            "id": f"src-photo-{slug.replace('_', '-')}",
            "title": rec["title"],
            "shortTitle": f"SMU GCD #{iid} ({dlabel})",
            "institution": "SMU DeGolyer Library — George W. Cook Dallas/Texas Image Collection",
            "sourceType": "archival_photograph",
            "dateLabel": dlabel,
            "year": yr,
            "url": rec["url"],
            "manifestUrl": rec["iiif_url"],
            "callNumber": f"gcd/{iid}",
            "collection": "George W. Cook Dallas/Texas Image Collection",
            "rights": rec["rights"].strip(),
            "citation": f"{rec['title']}, {dlabel}. George W. Cook Dallas/Texas Image Collection, DeGolyer Library, Southern Methodist University (gcd/{iid}).",
            "reliability": "primary_institutional",
            "retrievedAt": RECORD_TIME,
        })

    WIKI_PHOTO_SPECS = [
        ("wiki_adolphus_baker_1970s.png", "File:Adolphus and Baker Hotel.png", 1974, "1970s",
         "The Adolphus Hotel (left) and Baker Hotel (right) flanking Commerce & Akard shortly before the Baker's 1980 implosion",
         (-96.7993, 32.7798), None, "intersection_approximate",
         ["place-adolphus-site", "struct-adolphus-hotel", "place-oriental-baker-site", "struct-baker-hotel"]),
        ("wiki_baker_hotel_demolition.png", "File:Baker Hotel Demolition.png", 1980, "June 29, 1980",
         "Controlled implosion of the 1925 Baker Hotel at Commerce & Akard on June 29, 1980",
         (-96.7994, 32.7798), 135.0, "intersection_approximate",
         ["place-oriental-baker-site", "struct-baker-hotel"]),
        ("wiki_adolphus_hotel__dallas__texas.jpg", "File:Adolphus Hotel, Dallas, Texas.jpg", 2019, "2019",
         "Beaux-Arts exterior facade of the 1912 Adolphus Hotel on Commerce Street",
         (-96.7998, 32.7796), 345.0, "intersection_approximate",
         ["place-adolphus-site", "struct-adolphus-hotel"]),
        ("wiki_adolphus_hotel_entrance__dallas__tx.jpg", "File:Adolphus Hotel Entrance. Dallas, TX.jpg", 2019, "2019",
         "Main Commerce Street portico entrance of the Adolphus Hotel",
         (-96.7999, 32.7798), 345.0, "exact_camera_position",
         ["place-adolphus-site", "struct-adolphus-hotel"]),
        ("wiki_dallas___majestic_theatre_lobby_01.jpg", "File:Dallas - Majestic Theatre lobby 01.jpg", 2009, "2009",
         "Restored Renaissance Revival lobby of the 1921 Majestic Theatre, lone survivor of Elm Street Theater Row",
         (-96.7950, 32.7827), None, "exact_camera_position",
         ["place-majestic-theatre", "struct-majestic-theatre"]),
        ("wiki_dallas___municipal_building_01a.jpg", "File:Dallas - Municipal Building 01A.jpg", 2009, "2009",
         "Beaux-Arts limestone facade of the 1914 Dallas Municipal Building at 106 S. Harwood Street",
         (-96.7941, 32.7815), 95.0, "intersection_approximate",
         ["place-dallas-municipal-bldg", "struct-dallas-municipal-bldg"]),
        ("wiki_dallas___wilson_building_01.jpg", "File:Dallas - Wilson Building 01.jpg", 2011, "2011",
         "Second Empire / French Renaissance exterior of the 1904 Wilson Building on Main Street",
         (-96.7975, 32.7811), 350.0, "intersection_approximate",
         ["place-wilson-building", "struct-wilson-building"]),
        ("wiki_dallas___wilson_building_detail_01.jpg", "File:Dallas - Wilson Building detail 01.jpg", 2011, "2011",
         "Architectural cornice and terra-cotta facade detail of the 1904 Wilson Building",
         (-96.7975, 32.7812), None, "block_approximate",
         ["place-wilson-building", "struct-wilson-building"]),
    ]

    for fname, wtitle, yr, dlabel, subj, _, _, _, _ in WIKI_PHOTO_SPECS:
        w = wiki_cat.get(wtitle, {})
        slug = Path(fname).stem
        lic = w.get("license") or "Creative Commons / Public Domain (Wikimedia Commons)"
        artist = clean_attribution(w.get("artist") or "Wikimedia Commons Contributor")
        sources.append({
            "id": f"src-photo-{slug.replace('_', '-')}",
            "title": wtitle.replace("File:", ""),
            "shortTitle": f"Wikimedia: {wtitle.replace('File:', '').rsplit('.', 1)[0]} ({dlabel})",
            "institution": "Wikimedia Commons",
            "sourceType": "archival_photograph",
            "dateLabel": dlabel,
            "year": yr,
            "url": w.get("descriptionurl") or f"https://commons.wikimedia.org/wiki/{wtitle.replace(' ', '_')}",
            "collection": "Wikimedia Commons — Dallas Historic Architecture",
            "rights": f"{lic} — Attribution: {artist}",
            "citation": f"{artist}, '{wtitle.replace('File:', '')}', {dlabel}, via Wikimedia Commons ({lic}).",
            "reliability": "secondary_archival" if yr >= 2000 else "primary_institutional",
            "retrievedAt": RECORD_TIME,
        })

    # -------------------------------------------------------------------------
    # 2. MAP SHEETS (15 validated sheets across 6 historical epochs)
    # -------------------------------------------------------------------------
    map_sheets: list[dict[str, Any]] = []
    coverage_polygons: list[dict[str, Any]] = []

    for slug, yr, sheet_num, vol, ut_id, short_title in SANBORN_META:
        entry = sheet_lookup[slug]
        ga = entry["georef_audit"]
        epoch_id = f"epoch-{yr}"
        src_id = f"src-{slug.replace('_', '-')}"
        scale_lbl = (
            "1:2,400 (200 ft = 1 in — Congested District Overview)"
            if slug == "sanborn_1921_s1c"
            else "1:600 (50 ft = 1 in — Sanborn Fire Insurance Footprint Scale)"
        )
        # Honest coverage mask for split-panel 1892 Sheet 16: clip strictly to north georeferenced panel (north of Pacific Ave)
        # so the non-geographic Ross/San Jacinto inset printed below the dashed cut line never falsely marks Elm & Ervay covered in 1892!
        sheet_cov_poly = entry["coveragePolygon"]
        sheet_cov_area = float(entry["coverageAreaM2"])
        if slug == "sanborn_1892_s16":
            north_halfspace = Polygon([
                (-96.8030, 32.78155),
                (-96.7945, 32.78315),
                (-96.7945, 32.78700),
                (-96.8030, 32.78700),
                (-96.8030, 32.78155),
            ])
            clipped = shape(sheet_cov_poly).intersection(north_halfspace)
            if clipped.geom_type == "MultiPolygon":
                clipped = max(clipped.geoms, key=lambda g: g.area)
            ring = [[round(float(x), 7), round(float(y), 7)] for x, y in clipped.exterior.coords]
            if ring[0] != ring[-1]:
                ring.append(ring[0])
            sheet_cov_poly = {"type": "Polygon", "coordinates": [ring]}
            utm_ring = [T_4326_TO_UTM14.transform(lon, lat) for lon, lat in ring]
            sheet_cov_area = round(float(Polygon(utm_ring).area), 1)

        map_sheets.append({
            "id": slug,
            "sourceId": src_id,
            "epochId": epoch_id,
            "year": yr,
            "title": short_title,
            "sheetNumber": sheet_num,
            "volume": vol,
            "imageUrl": entry["output_webp"],
            "thumbnailUrl": entry["output_webp"],
            "imageWidthPx": int(entry["width_px"]),
            "imageHeightPx": int(entry["height_px"]),
            "bounds": entry["bounds"],
            "cornerCoordinates": entry["cornerCoordinates"],
            "coveragePolygon": sheet_cov_poly,
            "georef": {
                "version": ga["version"],
                "method": ga["method"],
                "crs": "EPSG:3857",
                "controlPoints": ga["controlPoints"],
                "rmsErrorMeters": ga["rmsErrorMeters"],
                "maxResidualMeters": ga["maxResidualMeters"],
                "estimatedUncertaintyMeters": ga["estimatedUncertaintyMeters"],
                "georeferencedBy": "Ghost Earth Pipeline (re-georeferenced from UT GeoData COG)" if slug == "sanborn_1921_s07" else "UT Austin Libraries GeoData (audited against OSM in EPSG:32614)",
                "georeferencedAt": RECORD_TIME,
                "notes": ga["notes"],
            },
            "scaleLabel": scale_lbl,
            "reviewStatus": "corroborated",
        })
        coverage_polygons.append({
            "id": f"cov-{slug.replace('_', '-')}",
            "epochId": epoch_id,
            "year": yr,
            "mapSheetId": slug,
            "sourceId": src_id,
            "label": f"{yr} Sanborn {sheet_num} Mapped Coverage",
            "coverageKind": "partial_block_mapping" if slug == "sanborn_1921_s1c" else "full_footprint_mapping",
            "geometry": sheet_cov_poly,
            "areaM2": sheet_cov_area,
            "notes": (
                "Clipped strictly to the primary georeferenced north panel (north of Pacific Avenue); excludes the non-geographic Ross/San Jacinto inset printed below the sheet cut line."
                if slug == "sanborn_1892_s16"
                else f"Non-collar valid cartographic footprint of {short_title}."
            ),
        })

    # 1930 Fairchild Aerial
    e30 = sheet_lookup["dallas_1930_fairchild"]
    ga30 = e30["georef_audit"]
    map_sheets.append({
        "id": "dallas_1930_fairchild",
        "sourceId": "src-smu-1930-fairchild",
        "epochId": "epoch-1930",
        "year": 1930,
        "title": "October 1930 Fairchild Aerial Survey — Downtown Dallas",
        "sheetNumber": "Plate 52B",
        "imageUrl": e30["output_webp"],
        "thumbnailUrl": e30["output_webp"],
        "imageWidthPx": int(e30["width_px"]),
        "imageHeightPx": int(e30["height_px"]),
        "bounds": e30["bounds"],
        "cornerCoordinates": e30["cornerCoordinates"],
        "coveragePolygon": e30["coveragePolygon"],
        "georef": {
            "version": ga30["version"],
            "method": ga30["method"],
            "crs": "EPSG:3857",
            "controlPoints": ga30["controlPoints"],
            "rmsErrorMeters": ga30["rmsErrorMeters"],
            "maxResidualMeters": ga30["maxResidualMeters"],
            "estimatedUncertaintyMeters": ga30["estimatedUncertaintyMeters"],
            "georeferencedBy": "Ghost Earth Georeferencing Pipeline (21 OSM intersections, EPSG:32614 audit)",
            "georeferencedAt": RECORD_TIME,
            "notes": ga30["notes"],
        },
        "scaleLabel": "Approx. 1:7,200 (unrectified single-frame aerial photograph warp, NOT orthophoto)",
        "reviewStatus": "corroborated",
    })
    coverage_polygons.append({
        "id": "cov-dallas-1930-fairchild",
        "epochId": "epoch-1930",
        "year": 1930,
        "mapSheetId": "dallas_1930_fairchild",
        "sourceId": "src-smu-1930-fairchild",
        "label": "1930 Fairchild Aerial Downtown Coverage",
        "coverageKind": "aerial_orthophoto",
        "geometry": e30["coveragePolygon"],
        "areaM2": float(e30["coverageAreaM2"]),
        "notes": "Affine-warped unrectified October 1930 Fairchild aerial coverage across Downtown Dallas, Union Station, and pre-diversion Old Trinity meander.",
    })

    # 1930 Fairchild north-downtown / Uptown fringe (dmp051b)
    e30n = sheet_lookup["dallas_1930_fairchild_north"]
    ga30n = e30n["georef_audit"]
    m30n = e30n["metrics_utm14_meters"]
    map_sheets.append({
        "id": "dallas_1930_fairchild_north",
        "sourceId": "src-smu-1930-fairchild-north",
        "epochId": "epoch-1930",
        "year": 1930,
        "title": "October 1930 Fairchild Aerial Survey — North Downtown Dallas",
        "sheetNumber": "Plate 51B",
        "imageUrl": e30n["output_webp"],
        "thumbnailUrl": e30n["output_webp"],
        "imageWidthPx": int(e30n["width_px"]),
        "imageHeightPx": int(e30n["height_px"]),
        "bounds": e30n["bounds"],
        "cornerCoordinates": e30n["cornerCoordinates"],
        "coveragePolygon": e30n["coveragePolygon"],
        "georef": {
            "version": ga30n["version"],
            "method": ga30n["method"],
            "crs": "EPSG:3857",
            "controlPoints": ga30n["controlPoints"],
            "rmsErrorMeters": ga30n["rmsErrorMeters"],
            "maxResidualMeters": ga30n["maxResidualMeters"],
            "estimatedUncertaintyMeters": ga30n["estimatedUncertaintyMeters"],
            "georeferencedBy": (
                f"Ghost Earth Georeferencing Pipeline ({m30n['controlPointCount']} OSM control points, "
                f"{m30n['independentCheckpointCount']} independent checkpoints, EPSG:32614 audit)"
            ),
            "georeferencedAt": RECORD_TIME,
            "notes": ga30n["notes"],
        },
        "scaleLabel": "Unrectified single-frame aerial photograph warp, NOT an orthophoto (SMU catalog: 1 inch = 400 feet on the print)",
        "reviewStatus": "corroborated",
    })
    coverage_polygons.append({
        "id": "cov-dallas-1930-fairchild-north",
        "epochId": "epoch-1930",
        "year": 1930,
        "mapSheetId": "dallas_1930_fairchild_north",
        "sourceId": "src-smu-1930-fairchild-north",
        "label": "1930 Fairchild Aerial North Downtown Coverage",
        "coverageKind": "aerial_orthophoto",
        "geometry": e30n["coveragePolygon"],
        "areaM2": float(e30n["coverageAreaM2"]),
        "notes": (
            "Affine-warped unrectified October 1930 Fairchild frame dmp051b covering the north-downtown "
            "and Uptown fringe (Ross, McKinney, Cedar Springs, and the streets between Field and Live Oak). "
            "Not a DEM orthophoto. Oak Lawn at the north edge of the frame is the same affine extended beyond the control cluster."
        ),
    })

    # 1945 USDA Aerial
    e45 = sheet_lookup["dallas_1945_usda"]
    ga45 = e45["georef_audit"]
    map_sheets.append({
        "id": "dallas_1945_usda",
        "sourceId": "src-smu-1945-usda",
        "epochId": "epoch-1945",
        "year": 1945,
        "title": "1945 USAAF / USDA Aerial Survey — Downtown Dallas & Trinity Floodway",
        "sheetNumber": "Frame AGR-2",
        "imageUrl": e45["output_webp"],
        "thumbnailUrl": e45["output_webp"],
        "imageWidthPx": int(e45["width_px"]),
        "imageHeightPx": int(e45["height_px"]),
        "bounds": e45["bounds"],
        "cornerCoordinates": e45["cornerCoordinates"],
        "coveragePolygon": e45["coveragePolygon"],
        "georef": {
            "version": ga45["version"],
            "method": ga45["method"],
            "crs": "EPSG:3857",
            "controlPoints": ga45["controlPoints"],
            "rmsErrorMeters": ga45["rmsErrorMeters"],
            "maxResidualMeters": ga45["maxResidualMeters"],
            "estimatedUncertaintyMeters": ga45["estimatedUncertaintyMeters"],
            "georeferencedBy": "Ghost Earth Georeferencing Pipeline (12 OSM intersections, EPSG:32614 audit)",
            "georeferencedAt": RECORD_TIME,
            "notes": ga45["notes"],
        },
        "scaleLabel": "Approx. 1:20,000 (unrectified single-frame aerial photograph warp, NOT orthophoto)",
        "reviewStatus": "corroborated",
    })
    coverage_polygons.append({
        "id": "cov-dallas-1945-usda",
        "epochId": "epoch-1945",
        "year": 1945,
        "mapSheetId": "dallas_1945_usda",
        "sourceId": "src-smu-1945-usda",
        "label": "1945 USDA Aerial Downtown & Floodway Coverage",
        "coverageKind": "aerial_orthophoto",
        "geometry": e45["coveragePolygon"],
        "areaM2": float(e45["coverageAreaM2"]),
        "notes": "Affine-warped 1945 USDA aerial clipped cleanly at northern frame edge along Pacific/Elm.",
    })

    # 1958 USGS Topographic Quad
    e58 = sheet_lookup["dallas_1958_usgs_24k"]
    ga58 = e58["georef_audit"]
    map_sheets.append({
        "id": "dallas_1958_usgs_24k",
        "sourceId": "src-usgs-1958-dallas-24k",
        "epochId": "epoch-1958",
        "year": 1958,
        "title": "1958 USGS 1:24,000 Dallas Topographic Quadrangle (Photorevised 1981 — Infrastructure Reference)",
        "sheetNumber": "TX_Dallas_122222",
        "imageUrl": e58["output_webp"],
        "thumbnailUrl": e58["output_webp"],
        "imageWidthPx": int(e58["width_px"]),
        "imageHeightPx": int(e58["height_px"]),
        "bounds": e58["bounds"],
        "cornerCoordinates": e58["cornerCoordinates"],
        "coveragePolygon": e58["coveragePolygon"],
        "georef": {
            "version": ga58["version"],
            "method": ga58["method"],
            "crs": "EPSG:3857",
            "controlPoints": ga58["controlPoints"],
            "rmsErrorMeters": ga58["rmsErrorMeters"],
            "maxResidualMeters": ga58["maxResidualMeters"],
            "estimatedUncertaintyMeters": ga58["estimatedUncertaintyMeters"],
            "georeferencedBy": "USGS Historical Topographic Map Collection (reprojected NAD27 Polyconic -> EPSG:3857)",
            "georeferencedAt": RECORD_TIME,
            "notes": ga58["notes"],
        },
        "scaleLabel": e58["scaleLabel"],
        "reviewStatus": "corroborated",
    })
    coverage_polygons.append({
        "id": "cov-dallas-1958-usgs-24k",
        "epochId": "epoch-1958",
        "year": 1958,
        "mapSheetId": "dallas_1958_usgs_24k",
        "sourceId": "src-usgs-1958-dallas-24k",
        "label": "1958 USGS 1:24,000 Infrastructure Study Extent",
        "coverageKind": "corridor_survey",
        "geometry": e58["coveragePolygon"],
        "areaM2": float(e58["coverageAreaM2"]),
        "notes": "1:24,000 regional topographic extent covering Central Expressway, Memorial Auditorium, Trinity Floodway, and downtown rail lines (not parcel-scale footprint mapping).",
    })

    # 2026 Contemporary OSM Baseline coverage polygon
    osm_cov_ring = [
        [-96.8140, 32.7890],
        [-96.7880, 32.7890],
        [-96.7880, 32.7730],
        [-96.8140, 32.7730],
        [-96.8140, 32.7890],
    ]
    osm_utm = [T_4326_TO_UTM14.transform(x, y) for x, y in osm_cov_ring]
    coverage_polygons.append({
        "id": "cov-dallas-2026-osm",
        "epochId": "epoch-2026",
        "year": 2026,
        "sourceId": "src-osm-2026-buildings",
        "label": "2026 OpenStreetMap Downtown Dallas Building Survey Extent",
        "coverageKind": "contemporary_osm",
        "geometry": {"type": "Polygon", "coordinates": [osm_cov_ring]},
        "areaM2": round(float(Polygon(osm_utm).area), 1),
        "notes": "Contemporary OpenStreetMap downtown Dallas study extent used as the present-day comparison baseline.",
    })

    # -------------------------------------------------------------------------
    # 3. EPOCHS (6 historical observation epochs + 2026 Present baseline)
    # -------------------------------------------------------------------------
    epochs = [
        {
            "id": "epoch-1892",
            "year": 1892,
            "label": "1892 Sanborn Survey",
            "dateLabel": "1892",
            "epochType": "historical_map",
            "primarySourceIds": ["src-sanborn-1892-s07", "src-sanborn-1892-s16"],
            "mapSheetIds": ["sanborn_1892_s07", "sanborn_1892_s16"],
            "coveragePolygonIds": ["cov-sanborn-1892-s07", "cov-sanborn-1892-s16"],
            "summary": "Victorian commercial Dallas at the opening of Old Red Courthouse: Sanger Bros. dry goods, Grand Windsor Hotel, Dallas Opera House, and the Dallas Morning News along Commerce, Main, and Elm.",
        },
        {
            "id": "epoch-1905",
            "year": 1905,
            "label": "1905 Sanborn Survey",
            "dateLabel": "1905",
            "epochType": "historical_map",
            "primarySourceIds": [
                "src-sanborn-1905-s04",
                "src-sanborn-1905-s07",
                "src-sanborn-1905-s106",
                "src-sanborn-1905-s107",
                "src-sanborn-1905-s108",
                "src-worley-dir-1905",
            ],
            "mapSheetIds": [
                "sanborn_1905_s04",
                "sanborn_1905_s07",
                "sanborn_1905_s106",
                "sanborn_1905_s107",
                "sanborn_1905_s108",
            ],
            "coveragePolygonIds": [
                "cov-sanborn-1905-s04",
                "cov-sanborn-1905-s07",
                "cov-sanborn-1905-s106",
                "cov-sanborn-1905-s107",
                "cov-sanborn-1905-s108",
            ],
            "summary": "Five contiguous 1:600 Sanborn sheets capturing pre-skyscraper Dallas just before the 1908 Trinity Flood: Old 1889 City Hall, Oriental Hotel, Wilson Building, Old Federal Post Office, Carnegie Public Library, and the Murphy Street Santa Fe Depot.",
        },
        {
            "id": "epoch-1921",
            "year": 1921,
            "label": "1921 Sanborn Survey",
            "dateLabel": "1921",
            "epochType": "historical_map",
            "primarySourceIds": [
                "src-sanborn-1921-s1c",
                "src-sanborn-1921-s02",
                "src-sanborn-1921-s07",
                "src-sanborn-1921-s08",
                "src-sanborn-1921-s11",
            ],
            "mapSheetIds": [
                "sanborn_1921_s1c",
                "sanborn_1921_s02",
                "sanborn_1921_s07",
                "sanborn_1921_s08",
                "sanborn_1921_s11",
            ],
            "coveragePolygonIds": [
                "cov-sanborn-1921-s1c",
                "cov-sanborn-1921-s02",
                "cov-sanborn-1921-s07",
                "cov-sanborn-1921-s08",
                "cov-sanborn-1921-s11",
            ],
            "summary": "High-rise transformation of the Main–Elm–Commerce spine: Adolphus Hotel + Annex (re-georeferenced Sheet 7), Kirby/Busch Bldg, Praetorian Bldg, Neiman Marcus, Oriental Hotel's final years, Magnolia Bldg construction lot, and full congested-district overview (Sheet 1c).",
        },
        {
            "id": "epoch-1930",
            "year": 1930,
            "label": "1930 Fairchild Aerial",
            "dateLabel": "October 1930",
            "epochType": "aerial_imagery",
            "primarySourceIds": ["src-smu-1930-fairchild", "src-smu-1930-fairchild-north", "src-worley-dir-1930"],
            "mapSheetIds": ["dallas_1930_fairchild", "dallas_1930_fairchild_north"],
            "coveragePolygonIds": ["cov-dallas-1930-fairchild", "cov-dallas-1930-fairchild-north"],
            "summary": "Peak pre-Depression vertical aerial view showing the Baker Hotel, Magnolia Building, Medical Arts Building, Elm Street Theater Row, Union Station's 10 tracks, H&TC Railroad corridor, and the Old Trinity River meander right before floodway diversion. A second Fairchild frame (dmp051b) continues the same flight north across Ross, McKinney, and Cedar Springs.",
        },
        {
            "id": "epoch-1945",
            "year": 1945,
            "label": "1945 USDA Aerial",
            "dateLabel": "1945",
            "epochType": "aerial_imagery",
            "primarySourceIds": ["src-smu-1945-usda"],
            "mapSheetIds": ["dallas_1945_usda"],
            "coveragePolygonIds": ["cov-dallas-1945-usda"],
            "summary": "Post-floodway wartime aerial documenting the redirected Trinity River channel, completed Dealey Plaza Triple Underpass (1940), and the 1943 Mercantile National Bank tower on the vanished Federal Post Office block.",
        },
        {
            "id": "epoch-1958",
            "year": 1958,
            "label": "1958 USGS Topographic Quad",
            "dateLabel": "1958",
            "epochType": "historical_map",
            "primarySourceIds": ["src-usgs-1958-dallas-24k"],
            "mapSheetIds": ["dallas_1958_usgs_24k"],
            "coveragePolygonIds": ["cov-dallas-1958-usgs-24k"],
            "summary": "1:24,000 USGS topographic reference capturing the highway era: Central Expressway replacing the H&TC rail line, Stemmons/Trinity levees, Memorial Auditorium, and the Statler Hilton era (infrastructure/regional scale only).",
        },
        {
            "id": "epoch-2026",
            "year": 2026,
            "label": "2026 Contemporary Survey",
            "dateLabel": "2026 (Present)",
            "epochType": "contemporary_baseline",
            "primarySourceIds": ["src-osm-2026-buildings"],
            "mapSheetIds": [],
            "coveragePolygonIds": ["cov-dallas-2026-osm"],
            "summary": "Contemporary OpenStreetMap downtown Dallas footprint and street-network baseline used to measure persistence, demolition, and urban morphology change.",
            "isBaseline": True,
        },
    ]

    # -------------------------------------------------------------------------
    # 4. CURATED RESEARCHED PLACES, STRUCTURES, MULTI-EPOCH OBSERVATIONS, CLAIMS
    # -------------------------------------------------------------------------
    surv = extracted["surviving_landmarks"]
    van = extracted["vanished_landmarks"]
    phases = extracted["historical_phases"]

    places: list[dict[str, Any]] = []
    structures: list[dict[str, Any]] = []
    observations: list[dict[str, Any]] = []
    claims: list[dict[str, Any]] = []
    edges: list[dict[str, Any]] = []

    obs_counter = 0
    claim_counter = 0
    edge_counter = 0

    def add_observation(
        entity_id: str,
        entity_type: str,
        epoch_id: str,
        year: int,
        source_id: str,
        geometry: dict[str, Any],
        extraction_method: str,
        uncertainty_m: float,
        sheet_id: str | None = None,
        page_or_plate: str | None = None,
        quote: str | None = None,
        centroid: list[float] | None = None,
    ) -> str:
        nonlocal obs_counter
        obs_counter += 1
        oid = f"obs-{obs_counter:04d}"
        ev_ref: dict[str, Any] = {"sourceId": source_id}
        if sheet_id:
            ev_ref["sheetId"] = sheet_id
            if centroid:
                crop = compute_crop_box(sheet_lookup[sheet_id], centroid[0], centroid[1], 360, 360)
                if crop:
                    ev_ref["cropBox"] = crop
        if page_or_plate:
            ev_ref["pageOrPlate"] = page_or_plate
        if quote:
            ev_ref["quote"] = quote

        georef_ver = (
            sheet_lookup[sheet_id]["georef_audit"]["version"]
            if sheet_id and sheet_id in sheet_lookup
            else "osm-wgs84-2026"
        )
        observations.append({
            "id": oid,
            "entityId": entity_id,
            "entityType": entity_type,
            "epochId": epoch_id,
            "sourceId": source_id,
            "observationDate": str(year),
            "observationYear": year,
            "geometry": geometry,
            "geometryType": geometry["type"],
            "crs": "EPSG:4326",
            "extractionMethod": extraction_method,
            "georefVersion": georef_ver,
            "positionalUncertaintyMeters": uncertainty_m,
            "reviewStatus": "corroborated",
            "evidenceRef": ev_ref,
        })
        return oid

    def add_claim(
        subject_id: str,
        subject_type: str,
        predicate: str,
        statement: str,
        source_ids: list[str],
        year_range: list[int | None] | None = None,
        sheet_id: str | None = None,
        centroid: list[float] | None = None,
        caption: str | None = None,
        confidence_profile: dict[str, Any] | None = None,
        review_status: str = "corroborated",
        conflict_note: str | None = None,
        crop_px: int = 360,
    ) -> str:
        nonlocal claim_counter
        claim_counter += 1
        cid = f"claim-{claim_counter:04d}"
        ev_reg = None
        if sheet_id and centroid:
            ev_reg = make_evidence_region(
                sheet_id, sheet_lookup, centroid[0], centroid[1], caption or statement[:110], crop_px
            )
        rec: dict[str, Any] = {
            "id": cid,
            "subjectEntityId": subject_id,
            "subjectEntityType": subject_type,
            "predicate": predicate,
            "statement": statement,
            "sourceIds": source_ids,
            "evidenceRegion": ev_reg,
            "confidence": confidence_profile or conf("primary_institutional", "footprint_verified", "year_documented", "corroborated"),
            "reviewStatus": review_status,
        }
        if year_range:
            rec["yearRange"] = year_range
        if conflict_note:
            rec["conflictNote"] = conflict_note
        claims.append(rec)
        return cid

    def add_edge(
        etype: str,
        from_id: str,
        to_id: str,
        label: str,
        source_ids: list[str],
        temporal: dict[str, Any] | None = None,
        notes: str | None = None,
    ) -> None:
        nonlocal edge_counter
        edge_counter += 1
        rec: dict[str, Any] = {
            "id": f"edge-{edge_counter:04d}",
            "type": etype,
            "fromId": from_id,
            "toId": to_id,
            "label": label,
            "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"),
            "sourceIds": source_ids,
        }
        if temporal:
            rec["temporalBounds"] = temporal
        if notes:
            rec["notes"] = notes
        edges.append(rec)

    # Helper: pick best Sanborn/aerial sheet covering (lon, lat) for an epoch year
    EPOCH_SHEET_PRIORITY = {
        1892: ["sanborn_1892_s07", "sanborn_1892_s16"],
        1905: ["sanborn_1905_s04", "sanborn_1905_s07", "sanborn_1905_s106", "sanborn_1905_s107", "sanborn_1905_s108"],
        1921: ["sanborn_1921_s02", "sanborn_1921_s07", "sanborn_1921_s08", "sanborn_1921_s11", "sanborn_1921_s1c"],
        1930: ["dallas_1930_fairchild", "dallas_1930_fairchild_north"],
        1945: ["dallas_1945_usda"],
        1958: ["dallas_1958_usgs_24k"],
    }

    def best_sheet_for_epoch(year: int, centroid: list[float]) -> str | None:
        pt_g = Point(centroid[0], centroid[1])
        for sid in EPOCH_SHEET_PRIORITY.get(year, []):
            cov = shape(sheet_lookup[sid]["coveragePolygon"])
            if cov.buffer(0.0001).contains(pt_g):
                return sid
        return None

    def source_for_sheet(sheet_id: str | None, year: int) -> str:
        if sheet_id == "dallas_1930_fairchild":
            return "src-smu-1930-fairchild"
        if sheet_id == "dallas_1930_fairchild_north":
            return "src-smu-1930-fairchild-north"
        if sheet_id == "dallas_1945_usda":
            return "src-smu-1945-usda"
        if sheet_id == "dallas_1958_usgs_24k":
            return "src-usgs-1958-dallas-24k"
        if sheet_id and sheet_id.startswith("sanborn_"):
            return f"src-{sheet_id.replace('_', '-')}"
        if year == 2026:
            return "src-osm-2026-buildings"
        return "src-dallas-municipal-archives"

    # Build the 33 researched iconic Dallas Places (including 8 multi-era stratigraphic succession sites!)
    PLACE_DEFS = [
        # --- 8 MULTI-ERA SUCCESSION SITES ---
        {
            "id": "place-courthouse-square",
            "name": "Dallas County Courthouse Square (Old Red Site)",
            "alternateNames": ["Courthouse Block", "100 South Houston Street"],
            "placeType": "building_site",
            "modernAddress": "100 S Houston St, Dallas, TX 75202",
            "historicalAddresses": [
                {"address": "Commerce & Houston Sts (Courthouse Square)", "streetName": "Houston Street", "validFromYear": 1850, "validToYear": 2026, "sourceId": "src-thc-nrhp"}
            ],
            "corridor": "Houston Street / Courthouse & Rail Edge",
            "neighborhood": "West End / Dealey Plaza",
            "geom_ref": ("surv", "struct-old-red-courthouse"),
            "contemporaryContext": "Occupied by the restored 1892 Old Red Courthouse (Old Red Museum of Dallas County History & Culture), facing Dealey Plaza.",
            "summary": "Civic anchor of Dallas since 1850, hosting six successive county courthouses including the burned 1872 Fourth Courthouse and the surviving 1892 Romanesque Revival 'Old Red' Courthouse.",
            "temporal": tb("exact", 1872, 2026, 1850, 1872, None, None, "1850–present"),
            "sources": ["src-photo-smu-gcd-001-courthouse-1872", "src-sanborn-1921-s1c", "src-smu-1930-fairchild", "src-thc-nrhp", "src-osm-2026-buildings"],
            "tags": ["civic", "courthouse", "succession", "west-end"],
        },
        {
            "id": "place-adolphus-site",
            "name": "1321 Commerce Street (Old City Hall / Adolphus Hotel Site)",
            "alternateNames": ["Commerce & Akard NW Corner", "Block 70"],
            "placeType": "building_site",
            "modernAddress": "1321 Commerce St, Dallas, TX 75202",
            "historicalAddresses": [
                {"address": "315-317 Commerce St (Old City Hall)", "streetName": "Commerce Street", "blockNumber": "70", "validFromYear": 1889, "validToYear": 1910, "sourceId": "src-sanborn-1905-s106"},
                {"address": "1321 Commerce St (The Adolphus)", "streetName": "Commerce Street", "blockNumber": "70", "validFromYear": 1912, "validToYear": 2026, "sourceId": "src-sanborn-1921-s07"},
            ],
            "corridor": "Commerce Street Hotel & Civic Corridor",
            "neighborhood": "Main Street District",
            "geom_ref": ("surv", "struct-adolphus-hotel"),
            "contemporaryContext": "Occupied by the surviving 1912 Beaux-Arts Adolphus Hotel and its 1918 west annex at Commerce and Akard.",
            "summary": "Prime civic-to-hospitality succession corner: Dallas's 1889 Second Empire City Hall stood here until demolished in 1910 for Adolphus Busch's 22-story luxury hotel.",
            "temporal": tb("exact", 1889, 2026, 1889, 1889, None, None, "1889–present"),
            "sources": ["src-sanborn-1905-s106", "src-sanborn-1921-s07", "src-photo-smu-gcd-084-dallas-skyline-1914", "src-thc-nrhp", "src-osm-2026-buildings"],
            "tags": ["hospitality", "civic", "succession", "commerce-corridor"],
        },
        {
            "id": "place-oriental-baker-site",
            "name": "1400 Commerce Street (Oriental Hotel / Baker Hotel / AT&T Plaza Site)",
            "alternateNames": ["Commerce & Akard SE Corner", "Block 78", "One AT&T Plaza"],
            "placeType": "building_site",
            "modernAddress": "208 S Akard St / 1400 Commerce St, Dallas, TX 75202",
            "historicalAddresses": [
                {"address": "322-332 Commerce St (Oriental Hotel, pre-1911 numbering)", "streetName": "Commerce Street", "blockNumber": "78", "validFromYear": 1893, "validToYear": 1911, "sourceId": "src-sanborn-1905-s107"},
                {"address": "1400-1416 Commerce St (Oriental / Baker Hotel)", "streetName": "Commerce Street", "blockNumber": "78", "validFromYear": 1911, "validToYear": 1980, "sourceId": "src-sanborn-1921-s08"},
            ],
            "corridor": "Commerce Street Hotel & Civic Corridor",
            "neighborhood": "Main Street District",
            "geom_ref": ("van", "struct-baker-hotel"),
            "contemporaryContext": "Occupied today by Whitacre Tower (One AT&T Plaza, 1984) and the AT&T Discovery District plaza following the Baker Hotel's 1980 implosion.",
            "summary": "Three-generation landmark hospitality site directly across Akard from the Adolphus: the 1893 Romanesque Oriental Hotel gave way in 1924 to the 17-story Baker Hotel, which was imploded in 1980.",
            "temporal": tb("exact", 1893, 2026, 1893, 1893, None, None, "1893–present"),
            "sources": ["src-sanborn-1905-s107", "src-sanborn-1921-s08", "src-photo-smu-gcd-044-oriental-hotel-1908", "src-photo-wiki-adolphus-baker-1970s", "src-photo-wiki-baker-hotel-demolition", "src-smu-1930-fairchild"],
            "tags": ["hospitality", "vanished", "succession", "commerce-corridor"],
        },
        {
            "id": "place-mercantile-post-office-site",
            "name": "1800 Main Street (Old Federal Post Office / Mercantile Bank Site)",
            "alternateNames": ["Ervay & Commerce NE Corner", "Block 96", "The Merc"],
            "placeType": "building_site",
            "modernAddress": "1800 Main St, Dallas, TX 75201",
            "historicalAddresses": [
                {"address": "Ervay St between Commerce & Main (U.S. Post Office & Federal Bldg)", "streetName": "Ervay Street", "blockNumber": "96", "validFromYear": 1888, "validToYear": 1939, "sourceId": "src-sanborn-1905-s108"},
                {"address": "1800 Main St (Mercantile National Bank Bldg)", "streetName": "Main Street", "blockNumber": "96", "validFromYear": 1943, "validToYear": 2026, "sourceId": "src-smu-1945-usda"},
            ],
            "corridor": "Main Street Commercial Spine",
            "neighborhood": "Main Street District",
            "geom_ref": ("surv", "struct-mercantile-bank"),
            "contemporaryContext": "Occupied by the restored 1943 Moderne Mercantile National Bank Building (now 'The Merc' residences and retail).",
            "summary": "Federal civic landmark turned Art Moderne skyline icon: the 1888 limestone U.S. Post Office and Federal Courthouse occupied this corner until razed in 1939 for the Mercantile Bank tower.",
            "temporal": tb("exact", 1888, 2026, 1888, 1888, None, None, "1888–present"),
            "sources": ["src-sanborn-1905-s108", "src-sanborn-1921-s11", "src-photo-smu-gcd-063-federal-post-office-1906", "src-smu-1945-usda", "src-osm-2026-buildings"],
            "tags": ["civic", "office", "succession", "main-street"],
        },
        {
            "id": "place-titche-old-majestic-site",
            "name": "1900 Elm Street (Original 1905 Majestic Theatre / Titche-Goettinger Site)",
            "alternateNames": ["Elm & St. Paul SE Corner", "Block 107"],
            "placeType": "building_site",
            "modernAddress": "1900 Elm St, Dallas, TX 75201",
            "historicalAddresses": [
                {"address": "1900-1906 Elm St (Original Majestic Vaudeville Theatre)", "streetName": "Elm Street", "blockNumber": "107", "validFromYear": 1905, "validToYear": 1929, "sourceId": "src-sanborn-1921-s11"},
                {"address": "1900 Elm St (Titche-Goettinger Department Store)", "streetName": "Elm Street", "blockNumber": "107", "validFromYear": 1929, "validToYear": 2026, "sourceId": "src-smu-1930-fairchild"},
            ],
            "corridor": "Elm Street / Theater Row",
            "neighborhood": "Main Street District",
            "geom_ref": ("surv", "struct-titche-goettinger"),
            "contemporaryContext": "Occupied by the surviving 1929 Titche-Goettinger Building (adapted as residential lofts and ground-floor retail).",
            "summary": "Documented directly on 1921 Sanborn Sheet 11 as the original 1905 Majestic Vaudeville Theatre; demolished in 1929 to erect Titche-Goettinger's flagship department store after the new Majestic opened across Elm.",
            "temporal": tb("exact", 1905, 2026, 1905, 1905, None, None, "1905–present"),
            "sources": ["src-sanborn-1921-s11", "src-smu-1930-fairchild", "src-thc-nrhp", "src-osm-2026-buildings"],
            "tags": ["entertainment", "commercial", "succession", "theater-row"],
        },
        {
            "id": "place-hilton-cumberland-site",
            "name": "1933 Main Street (Cumberland Presbyterian / Original 1925 Dallas Hilton Site)",
            "alternateNames": ["Commerce & Harwood NW Corner", "Block 108", "Hotel Indigo"],
            "placeType": "building_site",
            "modernAddress": "1933 Main St, Dallas, TX 75201",
            "historicalAddresses": [
                {"address": "Commerce & S. Harwood NW Corner (1st Cumberland Presbyterian Church)", "streetName": "Commerce Street", "blockNumber": "108", "validFromYear": 1895, "validToYear": 1919, "sourceId": "src-sanborn-1905-s108"},
                {"address": "1933 Main St (Dallas Hilton)", "streetName": "Main Street", "blockNumber": "108", "validFromYear": 1925, "validToYear": 2026, "sourceId": "src-smu-1930-fairchild"},
            ],
            "corridor": "Main Street Commercial Spine",
            "neighborhood": "Main Street District",
            "geom_ref": ("surv", "struct-dallas-hilton-1925"),
            "contemporaryContext": "Occupied by the surviving 1925 original Dallas Hilton building, now operating as Hotel Indigo Dallas Downtown.",
            "summary": "Three-phase corner recorded on 1905 Sheet 108 (First Cumberland Presbyterian Church), 1921 Sheet 11 (auto filling station), and 1930 Fairchild aerial (Conrad Hilton's first purpose-built high-rise hotel, 1925).",
            "temporal": tb("approx", 1905, 2026, 1890, 1905, None, None, "ca. 1895–present"),
            "sources": ["src-sanborn-1905-s108", "src-sanborn-1921-s11", "src-smu-1930-fairchild", "src-thc-nrhp", "src-osm-2026-buildings"],
            "tags": ["religious", "hospitality", "succession", "main-street"],
        },
        {
            "id": "place-carnegie-statler-site",
            "name": "1914–1926 Commerce Street (Carnegie Public Library / Statler Hilton Block)",
            "alternateNames": ["Commerce & Harwood SW Corner", "Block 97"],
            "placeType": "building_site",
            "modernAddress": "1914 Commerce St, Dallas, TX 75201",
            "historicalAddresses": [
                {"address": "Commerce & S. Harwood SW Corner (Dallas Public Library — Carnegie)", "streetName": "Commerce Street", "blockNumber": "97", "validFromYear": 1901, "validToYear": 1954, "sourceId": "src-sanborn-1905-s108"},
                {"address": "1914 Commerce St (Statler Hilton Hotel)", "streetName": "Commerce Street", "blockNumber": "97", "validFromYear": 1956, "validToYear": 2026, "sourceId": "src-dallas-municipal-archives"},
            ],
            "corridor": "Commerce Street Hotel & Civic Corridor",
            "neighborhood": "Main Street District",
            "geom_ref": ("surv", "struct-statler-hilton"),
            "contemporaryContext": "Occupied by the restored 1956 Mid-Century Modern Statler Hilton Hotel and adjacent Main Street/Harwood civic plaza.",
            "summary": "Block 97 housed Dallas's 1901 Beaux-Arts Carnegie Public Library (explicitly mapped on 1905 Sheet 108 and 1921 Sheet 11 at the SW corner of Commerce & Harwood) before mid-century redevelopment brought the 1956 Statler Hilton.",
            "temporal": tb("exact", 1901, 2026, 1901, 1901, None, None, "1901–present"),
            "sources": ["src-sanborn-1905-s108", "src-sanborn-1921-s11", "src-smu-1930-fairchild", "src-dallas-municipal-archives", "src-osm-2026-buildings"],
            "tags": ["civic", "hospitality", "succession", "commerce-corridor"],
        },
        {
            "id": "place-santa-fe-murphy-site",
            "name": "1114 Commerce Street (GC&SF Freight Depot / Santa Fe Terminal Site)",
            "alternateNames": ["Commerce & Murphy SE Corner", "Block 63"],
            "placeType": "depot_site",
            "modernAddress": "1114 Commerce St, Dallas, TX 75242",
            "historicalAddresses": [
                {"address": "S. Murphy & Commerce (Gulf, Colorado & Santa Fe Depot)", "streetName": "Murphy Street", "blockNumber": "63", "validFromYear": 1887, "validToYear": 1923, "sourceId": "src-sanborn-1905-s106"},
                {"address": "1114 Commerce St (Santa Fe Terminal Building No. 1)", "streetName": "Commerce Street", "blockNumber": "63", "validFromYear": 1924, "validToYear": 2026, "sourceId": "src-smu-1930-fairchild"},
            ],
            "corridor": "Commerce Street Hotel & Civic Corridor",
            "neighborhood": "West End / Government District",
            "geom_ref": ("surv", "struct-santa-fe-terminal"),
            "contemporaryContext": "Occupied by the 1924 Santa Fe Terminal Building No. 1 (now Earle Cabell / Santa Fe Federal Building complex).",
            "summary": "1905 Sanborn Sheet 106 maps the brick Gulf, Colorado & Santa Fe Railway Freight & Express Depot with spur tracks running straight down Murphy Street; replaced in 1924 by the massive Santa Fe Terminal warehouse complex.",
            "temporal": tb("exact", 1887, 2026, 1887, 1887, None, None, "1887–present"),
            "sources": ["src-sanborn-1905-s106", "src-sanborn-1921-s07", "src-smu-1930-fairchild", "src-osm-2026-buildings"],
            "tags": ["rail_transport", "warehouse", "succession"],
        },

        # --- 12 SURVIVING HISTORIC LANDMARK PLACES ---
        {
            "id": "place-wilson-building",
            "name": "Wilson Building (1623 Main Street)",
            "alternateNames": ["Wilson Building & Annex", "1620-1624 Elm St", "Block 76½"],
            "placeType": "building_site",
            "modernAddress": "1623 Main St, Dallas, TX 75201",
            "historicalAddresses": [
                {"address": "1623 Main St / 1620-1624 Elm St", "streetName": "Main Street", "blockNumber": "76½", "validFromYear": 1904, "validToYear": 2026, "sourceId": "src-sanborn-1921-s08"}
            ],
            "corridor": "Main Street Commercial Spine",
            "neighborhood": "Main Street District",
            "geom_ref": ("surv", "struct-wilson-building"),
            "contemporaryContext": "Surviving 1904 Second Empire landmark (with its 1911 12-story Annex), restored as mixed-use apartments and ground-floor commercial space.",
            "summary": "Modeled after the Paris Opera House by Sanguinet & Staats for cattleman J.B. Wilson, photographed under steel erection in 1902 and housing Titche-Goettinger's department store through 1929.",
            "temporal": tb("exact", 1904, 2026, 1902, 1904, None, None, "1904–present"),
            "sources": ["src-photo-smu-gcd-066-wilson-bldg-construction-1902", "src-sanborn-1905-s07", "src-sanborn-1921-s08", "src-photo-wiki-dallas---wilson-building-01", "src-thc-nrhp", "src-osm-2026-buildings"],
            "tags": ["commercial", "office", "surviving", "main-street"],
        },
        {
            "id": "place-magnolia-building",
            "name": "Magnolia Building (1401 Commerce Street)",
            "alternateNames": ["Magnolia Petroleum Building", "Pegasus Building", "Magnolia Hotel Dallas"],
            "placeType": "building_site",
            "modernAddress": "1401 Commerce St, Dallas, TX 75202",
            "historicalAddresses": [
                {"address": "1401 Commerce St (NE corner Commerce & Akard)", "streetName": "Commerce Street", "blockNumber": "77", "validFromYear": 1922, "validToYear": 2026, "sourceId": "src-sanborn-1921-s08"}
            ],
            "corridor": "Commerce Street Hotel & Civic Corridor",
            "neighborhood": "Main Street District",
            "geom_ref": ("surv", "struct-magnolia-building"),
            "contemporaryContext": "Surviving 29-story Beaux-Arts skyscraper converted to the Magnolia Hotel Dallas Downtown, topped by the iconic neon red Pegasus.",
            "summary": "1921 Sanborn Sheet 8 explicitly annotates the cleared corner lot: 'Magnolia Petroleum Co. — 29 Story Fire Proof Office Building to be Built Here.' Opened in 1922 as the tallest building west of the Mississippi.",
            "temporal": tb("exact", 1922, 2026, 1921, 1922, None, None, "1922–present"),
            "sources": ["src-sanborn-1921-s08", "src-smu-1930-fairchild", "src-photo-smu-gcd-045-magnolia-pegasus-1938", "src-thc-nrhp", "src-osm-2026-buildings"],
            "tags": ["office", "hospitality", "surviving", "commerce-corridor"],
        },
        {
            "id": "place-majestic-theatre",
            "name": "Majestic Theatre (1925 Elm Street)",
            "alternateNames": ["New Majestic Theatre", "Interstate Amusement Majestic"],
            "placeType": "building_site",
            "modernAddress": "1925 Elm St, Dallas, TX 75201",
            "historicalAddresses": [
                {"address": "1925 Elm St (Theater Row)", "streetName": "Elm Street", "validFromYear": 1921, "validToYear": 2026, "sourceId": "src-smu-1930-fairchild"}
            ],
            "corridor": "Elm Street / Theater Row",
            "neighborhood": "Main Street District",
            "geom_ref": ("surv", "struct-majestic-theatre"),
            "contemporaryContext": "Restored city-owned performing arts theater — the sole surviving movie palace of downtown Dallas's historic Elm Street Theater Row.",
            "summary": "Designed by John Eberson for Karl Hoblitzelle's Interstate Amusement Company and opened April 11, 1921 as the crown jewel of Elm Street Theater Row.",
            "temporal": tb("exact", 1921, 2026, 1920, 1921, None, None, "1921–present"),
            "sources": ["src-smu-1930-fairchild", "src-photo-wiki-dallas---majestic-theatre-lobby-01", "src-thc-nrhp", "src-osm-2026-buildings"],
            "tags": ["entertainment", "surviving", "theater-row"],
        },
        {
            "id": "place-union-station",
            "name": "Dallas Union Station (400 South Houston Street)",
            "alternateNames": ["Union Terminal", "Eddie Bernice Johnson Union Station"],
            "placeType": "depot_site",
            "modernAddress": "400 S Houston St, Dallas, TX 75202",
            "historicalAddresses": [
                {"address": "400 S Houston St (Union Terminal)", "streetName": "Houston Street", "validFromYear": 1916, "validToYear": 2026, "sourceId": "src-sanborn-1921-s1c"}
            ],
            "corridor": "Houston Street / Courthouse & Rail Edge",
            "neighborhood": "Reunion District",
            "geom_ref": ("surv", "struct-union-station"),
            "contemporaryContext": "Surviving 1916 Beaux-Arts passenger headhouse serving Amtrak, Trinity Railway Express, and DART rail lines.",
            "summary": "Built by the Union Terminal Company (Jarvis Hunt, architect) to consolidate nine competing railroads into one grand Beaux-Arts gateway handling up to 80 trains daily.",
            "temporal": tb("exact", 1916, 2026, 1914, 1916, None, None, "1916–present"),
            "sources": ["src-sanborn-1921-s1c", "src-smu-1930-fairchild", "src-smu-1945-usda", "src-usgs-1958-dallas-24k", "src-thc-nrhp", "src-osm-2026-buildings"],
            "tags": ["rail_transport", "surviving", "houston-corridor"],
        },
        {
            "id": "place-interurban-building",
            "name": "Interurban Building (1500 Jackson Street)",
            "alternateNames": ["Dallas Interurban Terminal", "Texas Electric Railway Terminal"],
            "placeType": "depot_site",
            "modernAddress": "1500 Jackson St, Dallas, TX 75201",
            "historicalAddresses": [
                {"address": "1500 Jackson St (Browder & Jackson)", "streetName": "Jackson Street", "blockNumber": "78", "validFromYear": 1916, "validToYear": 2026, "sourceId": "src-sanborn-1921-s08"}
            ],
            "corridor": "Commerce Street Hotel & Civic Corridor",
            "neighborhood": "Main Street District",
            "geom_ref": ("surv", "struct-interurban-building"),
            "contemporaryContext": "Surviving 1916 8-story steel-frame terminal building restored as Interurban Building Apartments.",
            "summary": "Downtown hub of the Texas Electric Railway interurban network linking Dallas to Waco, Corsicana, Denison, and Fort Worth until electric interurban service ended in 1948.",
            "temporal": tb("exact", 1916, 2026, 1915, 1916, None, None, "1916–present"),
            "sources": ["src-sanborn-1921-s08", "src-smu-1930-fairchild", "src-thc-nrhp", "src-osm-2026-buildings"],
            "tags": ["rail_transport", "office", "surviving"],
        },
        {
            "id": "place-neiman-marcus",
            "name": "Neiman Marcus Downtown Flagship (1618 Main Street)",
            "alternateNames": ["Neiman-Marcus Co.", "Main & Ervay SW Corner"],
            "placeType": "building_site",
            "modernAddress": "1618 Main St, Dallas, TX 75201",
            "historicalAddresses": [
                {"address": "1618-1626 Main St (SW corner Main & Ervay)", "streetName": "Main Street", "blockNumber": "77", "validFromYear": 1914, "validToYear": 2026, "sourceId": "src-sanborn-1921-s08"}
            ],
            "corridor": "Main Street Commercial Spine",
            "neighborhood": "Main Street District",
            "geom_ref": ("surv", "struct-neiman-marcus"),
            "contemporaryContext": "Surviving and expanded flagship luxury department store operating continuously at Main and Ervay since 1914.",
            "summary": "Constructed in 1914 after fire destroyed Neiman-Marcus's original 1907 Elm Street store; explicitly mapped on 1921 Sanborn Sheet 8 as 'Neiman-Marcus Co. — Ladies' & Women's Wear.'",
            "temporal": tb("exact", 1914, 2026, 1914, 1914, None, None, "1914–present"),
            "sources": ["src-sanborn-1921-s08", "src-smu-1930-fairchild", "src-tsha-handbook", "src-osm-2026-buildings"],
            "tags": ["commercial", "surviving", "main-street"],
        },
        {
            "id": "place-kirby-building",
            "name": "Kirby Building (1509 Main Street)",
            "alternateNames": ["Busch Building", "Great Southern Life Insurance Co. Building"],
            "placeType": "building_site",
            "modernAddress": "1509 Main St, Dallas, TX 75201",
            "historicalAddresses": [
                {"address": "1501-1509 Main St (Great Southern Life Insurance Bldg)", "streetName": "Main Street", "blockNumber": "76", "validFromYear": 1913, "validToYear": 2026, "sourceId": "src-sanborn-1921-s08"}
            ],
            "corridor": "Main Street Commercial Spine",
            "neighborhood": "Main Street District",
            "geom_ref": ("surv", "struct-kirby-building"),
            "contemporaryContext": "Surviving 17-story Late Gothic Revival skyscraper converted to residential lofts ('The Kirby').",
            "summary": "Commissioned by Adolphus Busch in 1913 (Barnett, Haynes & Barnett), mapped on 1921 Sanborn Sheet 8 as the Great Southern Life Insurance Co. Building with A. Harris & Co. dry goods on lower floors.",
            "temporal": tb("exact", 1913, 2026, 1912, 1913, None, None, "1913–present"),
            "sources": ["src-sanborn-1921-s08", "src-smu-1930-fairchild", "src-thc-nrhp", "src-osm-2026-buildings"],
            "tags": ["office", "commercial", "surviving", "main-street"],
        },
        {
            "id": "place-sanger-brothers",
            "name": "Sanger Brothers Department Store Block (El Centro)",
            "alternateNames": ["Sanger Bros. Dry Goods", "Block 47", "Dallas College El Centro"],
            "placeType": "building_site",
            "modernAddress": "801 Main St, Dallas, TX 75202",
            "historicalAddresses": [
                {"address": "Elm, Main, Austin & Lamar (Block 47 — Sanger Bros.)", "streetName": "Elm Street", "blockNumber": "47", "validFromYear": 1882, "validToYear": 1965, "sourceId": "src-sanborn-1892-s07"}
            ],
            "corridor": "Main Street Commercial Spine",
            "neighborhood": "West End",
            "geom_ref": ("surv", "struct-sanger-brothers"),
            "contemporaryContext": "Surviving 1910 eight-story Sanger Brothers main building anchors the Dallas College El Centro campus.",
            "summary": "Documented across three consecutive Sanborn epochs (1892 Sheet 7, 1905 Sheet 4, 1921 Sheet 2) as Sanger Bros. grew from a corner wholesale/retail dry goods house into an entire full-block flagship emporium.",
            "temporal": tb("exact", 1892, 2026, 1882, 1892, None, None, "1882–present"),
            "sources": ["src-sanborn-1892-s07", "src-sanborn-1905-s04", "src-sanborn-1921-s02", "src-smu-1930-fairchild", "src-tsha-handbook", "src-osm-2026-buildings"],
            "tags": ["commercial", "surviving", "altered", "west-end"],
        },
        {
            "id": "place-dallas-municipal-bldg",
            "name": "Dallas Municipal Building (106 South Harwood Street)",
            "alternateNames": ["1914 Dallas City Hall", "Harwood Street City Hall"],
            "placeType": "building_site",
            "modernAddress": "106 S Harwood St, Dallas, TX 75201",
            "historicalAddresses": [
                {"address": "106 S Harwood St (Main & Harwood SE Corner)", "streetName": "Harwood Street", "validFromYear": 1914, "validToYear": 2026, "sourceId": "src-sanborn-1921-s1c"}
            ],
            "corridor": "Commerce Street Hotel & Civic Corridor",
            "neighborhood": "Main Street District",
            "geom_ref": ("surv", "struct-dallas-municipal-bldg"),
            "contemporaryContext": "Surviving 1914 Beaux-Arts civic landmark housing UNT Dallas College of Law and municipal courts.",
            "summary": "Built in 1914 (C.D. Hill & Co.) to replace the demolished 1889 City Hall at Commerce & Akard; served as Dallas City Hall and Police Headquarters until I.M. Pei's new City Hall opened in 1978.",
            "temporal": tb("exact", 1914, 2026, 1912, 1914, None, None, "1914–present"),
            "sources": ["src-sanborn-1921-s1c", "src-smu-1930-fairchild", "src-photo-wiki-dallas---municipal-building-01a", "src-dallas-municipal-archives", "src-osm-2026-buildings"],
            "tags": ["civic", "surviving", "harwood-corridor"],
        },
        {
            "id": "place-tsbd-plow-bldg",
            "name": "Southern Rock Island Plow Co. / Texas School Book Depository (411 Elm Street)",
            "alternateNames": ["Dallas County Administration Building", "Sixth Floor Museum"],
            "placeType": "building_site",
            "modernAddress": "411 Elm St, Dallas, TX 75202",
            "historicalAddresses": [
                {"address": "411 Elm St (NW corner Elm & Houston)", "streetName": "Elm Street", "validFromYear": 1901, "validToYear": 2026, "sourceId": "src-sanborn-1921-s1c"}
            ],
            "corridor": "Houston Street / Courthouse & Rail Edge",
            "neighborhood": "West End / Dealey Plaza",
            "geom_ref": ("surv", "struct-tsbd-plow-bldg"),
            "contemporaryContext": "Surviving 1901 seven-story red-brick warehouse housing Dallas County offices and the Sixth Floor Museum at Dealey Plaza.",
            "summary": "Rebuilt in 1901 in Romanesque Revival brick after an 1898 lightning fire destroyed the earlier 1894 Plow Co. warehouse; originally served farm-implement distribution along the adjacent rail spur.",
            "temporal": tb("exact", 1901, 2026, 1901, 1901, None, None, "1901–present"),
            "sources": ["src-sanborn-1921-s1c", "src-smu-1930-fairchild", "src-smu-1945-usda", "src-thc-nrhp", "src-osm-2026-buildings"],
            "tags": ["warehouse", "civic", "surviving", "west-end"],
        },
        {
            "id": "place-davis-republic-bank",
            "name": "Davis Building / Original Republic National Bank (1309 Main Street)",
            "alternateNames": ["Republic Bank Building (1926)", "1309 Main Street"],
            "placeType": "building_site",
            "modernAddress": "1309 Main St, Dallas, TX 75202",
            "historicalAddresses": [
                {"address": "1309 Main St (NE corner Main & Field)", "streetName": "Main Street", "validFromYear": 1926, "validToYear": 2026, "sourceId": "src-smu-1930-fairchild"}
            ],
            "corridor": "Main Street Commercial Spine",
            "neighborhood": "Main Street District",
            "geom_ref": ("surv", "struct-davis-republic-bank"),
            "contemporaryContext": "Surviving 20-story 1926 financial tower adapted as residential lofts.",
            "summary": "Constructed in 1926 for Republic National Bank (C.D. Hill & Co.), clearly rising along the north side of Main Street between Field and Akard in the October 1930 Fairchild aerial.",
            "temporal": tb("exact", 1926, 2026, 1925, 1926, None, None, "1926–present"),
            "sources": ["src-smu-1930-fairchild", "src-smu-1945-usda", "src-thc-nrhp", "src-osm-2026-buildings"],
            "tags": ["office", "surviving", "main-street"],
        },
        {
            "id": "place-first-baptist-sanctuary",
            "name": "First Baptist Church Historic Sanctuary (1707 San Jacinto Street)",
            "alternateNames": ["First Baptist Church of Dallas", "Ervay & Patterson Sanctuary"],
            "placeType": "building_site",
            "modernAddress": "1707 San Jacinto St, Dallas, TX 75201",
            "historicalAddresses": [
                {"address": "Ervay & Patterson Sts (First Baptist Church)", "streetName": "Ervay Street", "blockNumber": "239", "validFromYear": 1890, "validToYear": 2026, "sourceId": "src-sanborn-1892-s16"}
            ],
            "corridor": "Pacific Avenue Rail Corridor",
            "neighborhood": "Arts / North Downtown",
            "geom_ref": ("surv", "struct-first-baptist-sanctuary"),
            "contemporaryContext": "Surviving 1890 Victorian brick sanctuary preserved within the modern First Baptist Dallas campus.",
            "summary": "One of downtown Dallas's oldest surviving institutional buildings, dedicated in 1890 and already depicted as a pink masonry landmark on the 1892 Sanborn Sheet 16 inset panel.",
            "temporal": tb("exact", 1890, 2026, 1890, 1890, None, None, "1890–present"),
            "sources": ["src-sanborn-1892-s16", "src-sanborn-1921-s1c", "src-thc-nrhp", "src-osm-2026-buildings"],
            "tags": ["religious", "surviving"],
        },
        {
            "id": "place-dallas-power-light",
            "name": "Dallas Power & Light Building (1506 Commerce Street)",
            "alternateNames": ["DP&L Building", "1506 Commerce"],
            "placeType": "building_site",
            "modernAddress": "1506 Commerce St, Dallas, TX 75201",
            "historicalAddresses": [
                {"address": "1506 Commerce St (Block 78¼)", "streetName": "Commerce Street", "blockNumber": "78¼", "validFromYear": 1931, "validToYear": 2026, "sourceId": "src-smu-1945-usda"}
            ],
            "corridor": "Commerce Street Hotel & Civic Corridor",
            "neighborhood": "Main Street District",
            "geom_ref": ("surv", "struct-dallas-power-light"),
            "contemporaryContext": "Surviving 1931 Zigzag Art Deco utility headquarters converted to apartments.",
            "summary": "Constructed in 1931 (Lang & Witchell) directly north of DP&L's earlier Jackson Street substation shown on 1921 Sanborn Sheet 8.",
            "temporal": tb("exact", 1931, 2026, 1930, 1931, None, None, "1931–present"),
            "sources": ["src-sanborn-1921-s08", "src-smu-1945-usda", "src-thc-nrhp", "src-osm-2026-buildings"],
            "tags": ["office", "surviving", "commerce-corridor"],
        },
        {
            "id": "place-dealey-plaza",
            "name": "Dealey Plaza & Triple Underpass",
            "alternateNames": ["Western Gateway of Dallas", "Elm/Main/Commerce Triple Underpass"],
            "placeType": "plaza",
            "modernAddress": "400 Main St, Dallas, TX 75202",
            "historicalAddresses": [
                {"address": "West end of Elm, Main & Commerce Sts (WPA Triple Underpass)", "streetName": "Main Street", "validFromYear": 1940, "validToYear": 2026, "sourceId": "src-smu-1945-usda"}
            ],
            "corridor": "Houston Street / Courthouse & Rail Edge",
            "neighborhood": "West End / Dealey Plaza",
            "geom_ref": ("dealey", "dealey_plaza"),
            "contemporaryContext": "National Historic Landmark civic plaza and western entrance to downtown Dallas, bordered by the 1901 Depository and 1892 Old Red Courthouse.",
            "summary": "Constructed 1935–1940 as a WPA civic park and Triple Underpass linking downtown directly across the reclaimed Old Trinity River bed after the 1928–1932 floodway diversion (compare 1930 vs. 1945 aerials).",
            "temporal": tb("exact", 1940, 2026, 1935, 1940, None, None, "1940–present"),
            "sources": ["src-smu-1930-fairchild", "src-smu-1945-usda", "src-usgs-1958-dallas-24k", "src-thc-nrhp"],
            "tags": ["civic", "plaza", "surviving", "floodway"],
        },

        # --- 12 DEDICATED VANISHED HISTORIC LANDMARK PLACES ---
        {
            "id": "place-praetorian-building",
            "name": "Praetorian Building Site (1607 Main Street)",
            "alternateNames": ["Stone Place Tower", "First Skyscraper in Texas", "Block 76½"],
            "placeType": "building_site",
            "modernAddress": "1607 Main St, Dallas, TX 75201",
            "historicalAddresses": [
                {"address": "1601-1609 Main St (NE corner Main & Stone)", "streetName": "Main Street", "blockNumber": "76½", "validFromYear": 1909, "validToYear": 2013, "sourceId": "src-sanborn-1921-s08"}
            ],
            "corridor": "Main Street Commercial Spine",
            "neighborhood": "Main Street District",
            "geom_ref": ("van", "struct-praetorian-building"),
            "contemporaryContext": "Cleared in 2013 after 104 years; occupied today by the contemporary Forty Five Ten retail building and Main Street Garden corridor.",
            "summary": "Site of the 15-story 1909 Praetorian Building (C.W. Bulger & Son), widely recognized as the first skyscraper in Texas and the Southwest; documented on 1921 Sanborn Sheet 8 and demolished in 2013.",
            "temporal": tb("exact", 1909, 2013, 1907, 1909, 2013, 2013, "1909–2013"),
            "sources": ["src-sanborn-1921-s08", "src-photo-smu-gcd-084-dallas-skyline-1914", "src-smu-1930-fairchild", "src-dallas-municipal-archives"],
            "tags": ["office", "vanished", "main-street"],
        },
        {
            "id": "place-grand-windsor-hotel",
            "name": "Grand Windsor Hotel Site (Commerce & Market)",
            "alternateNames": ["Block 41", "Commerce, Market & Austin"],
            "placeType": "building_site",
            "modernAddress": "700 Commerce St, Dallas, TX 75202",
            "historicalAddresses": [
                {"address": "Commerce & S. Market NE Corner (Block 41 — Grand Windsor Hotel)", "streetName": "Commerce Street", "blockNumber": "41", "validFromYear": 1874, "validToYear": 1909, "sourceId": "src-sanborn-1892-s07"}
            ],
            "corridor": "Commerce Street Hotel & Civic Corridor",
            "neighborhood": "West End",
            "geom_ref": ("van", "struct-grand-windsor-hotel"),
            "contemporaryContext": "Redeveloped early-20th-century commercial block and surface/structured parking in the West End historic district.",
            "summary": "Dallas's premier 19th-century hotel, clearly mapped in blue-shaded fire-insurance ink across the south half of Block 41 on 1892 Sanborn Sheet 7 before demolition around 1909.",
            "temporal": tb("approx", 1892, 1909, 1874, 1882, 1908, 1910, "1874–ca. 1909"),
            "sources": ["src-sanborn-1892-s07", "src-worley-dir-1901", "src-tsha-handbook"],
            "tags": ["hospitality", "vanished", "west-end"],
        },
        {
            "id": "place-dallas-opera-house",
            "name": "Dallas Opera House Site (Commerce & Austin)",
            "alternateNames": ["Opera House Block", "Block 42"],
            "placeType": "building_site",
            "modernAddress": "714 Commerce St, Dallas, TX 75202",
            "historicalAddresses": [
                {"address": "Commerce & S. Austin SW Corner (Block 42 — Dallas Opera House)", "streetName": "Commerce Street", "blockNumber": "42", "validFromYear": 1883, "validToYear": 1921, "sourceId": "src-sanborn-1892-s07"}
            ],
            "corridor": "Commerce Street Hotel & Civic Corridor",
            "neighborhood": "West End",
            "geom_ref": ("van", "struct-dallas-opera-house"),
            "contemporaryContext": "Replaced by later commercial and courthouse-district redevelopment between Market and Austin Streets.",
            "summary": "Mapped on 1892 Sanborn Sheet 7 (Block 42) as 'DALLAS OPERA HO.' and captured in SMU's ca. 1910 hand-colored Opera House Block postcard after its post-1901 fire rebuilding.",
            "temporal": tb("exact", 1883, 1921, 1883, 1883, 1920, 1922, "1883–1921"),
            "sources": ["src-sanborn-1892-s07", "src-photo-smu-gcd-043-opera-house-block-1910", "src-sanborn-1921-s02"],
            "tags": ["entertainment", "vanished", "west-end"],
        },
        {
            "id": "place-palace-theatre",
            "name": "Palace Theatre Site (1625 Elm Street)",
            "alternateNames": ["Elm Street Theater Row — Palace", "1625 Elm"],
            "placeType": "building_site",
            "modernAddress": "1601 Elm St, Dallas, TX 75201",
            "historicalAddresses": [
                {"address": "1625 Elm St (Theater Row)", "streetName": "Elm Street", "validFromYear": 1921, "validToYear": 1970, "sourceId": "src-smu-1930-fairchild"}
            ],
            "corridor": "Elm Street / Theater Row",
            "neighborhood": "Main Street District",
            "geom_ref": ("van", "struct-palace-theatre"),
            "contemporaryContext": "Occupied today by the 56-story Santander Tower (formerly First International Building / Elm Place, 1974).",
            "summary": "Opulent 2,500-seat movie palace opened June 11, 1921 (Thomas W. Lamb, architect) anchoring Elm Street Theater Row until demolished in 1970 for high-rise banking redevelopment.",
            "temporal": tb("exact", 1921, 1970, 1920, 1921, 1970, 1970, "1921–1970"),
            "sources": ["src-smu-1930-fairchild", "src-smu-1945-usda", "src-dallas-municipal-archives", "src-tsha-handbook"],
            "tags": ["entertainment", "vanished", "theater-row"],
        },
        {
            "id": "place-melba-theatre",
            "name": "Melba Theatre Site (1913 Elm Street)",
            "alternateNames": ["Capri Theatre", "Hope Theatre", "Elm Street Theater Row — Melba"],
            "placeType": "building_site",
            "modernAddress": "1913 Elm St, Dallas, TX 75201",
            "historicalAddresses": [
                {"address": "1913 Elm St (Theater Row, west of Majestic)", "streetName": "Elm Street", "validFromYear": 1922, "validToYear": 1973, "sourceId": "src-smu-1930-fairchild"}
            ],
            "corridor": "Elm Street / Theater Row",
            "neighborhood": "Main Street District",
            "geom_ref": ("van", "struct-melba-theatre"),
            "contemporaryContext": "Occupied today by a contemporary parking structure and commercial frontage directly west of the surviving Majestic Theatre.",
            "summary": "Opened in 1922 as the Hope Theatre (renamed Melba, later Capri Cinerama) directly beside the Majestic Theatre on Elm Street; demolished in 1973.",
            "temporal": tb("exact", 1922, 1973, 1922, 1922, 1973, 1973, "1922–1973"),
            "sources": ["src-smu-1930-fairchild", "src-smu-1945-usda", "src-dallas-municipal-archives"],
            "tags": ["entertainment", "vanished", "theater-row"],
        },
        {
            "id": "place-old-mill-theatre",
            "name": "Old Mill / Rialto Theatre Site (1525 Elm Street)",
            "alternateNames": ["Rialto Theatre", "Elm Street Theater Row — Old Mill"],
            "placeType": "building_site",
            "modernAddress": "1525 Elm St, Dallas, TX 75201",
            "historicalAddresses": [
                {"address": "1525 Elm St (between Akard & Stone)", "streetName": "Elm Street", "validFromYear": 1913, "validToYear": 1955, "sourceId": "src-smu-1930-fairchild"}
            ],
            "corridor": "Elm Street / Theater Row",
            "neighborhood": "Main Street District",
            "geom_ref": ("van", "struct-old-mill-theatre"),
            "contemporaryContext": "Occupied today by mid-20th-century office tower frontage along the 1500 block of Elm Street.",
            "summary": "Early silent-film palace opened in 1913 as the Old Mill Theatre (later remodeled as the Rialto) along Elm Street Theater Row; demolished in 1955.",
            "temporal": tb("exact", 1913, 1955, 1913, 1913, 1955, 1955, "1913–1955"),
            "sources": ["src-sanborn-1921-s1c", "src-smu-1930-fairchild", "src-dallas-municipal-archives"],
            "tags": ["entertainment", "vanished", "theater-row"],
        },
        {
            "id": "place-medical-arts-building",
            "name": "Medical Arts Building Site (1719 Pacific Avenue)",
            "alternateNames": ["Pacific & St. Paul NW Corner", "Republic Center Tower II Site"],
            "placeType": "building_site",
            "modernAddress": "325 N St Paul St / 1719 Pacific Ave, Dallas, TX 75201",
            "historicalAddresses": [
                {"address": "1719 Pacific Ave (Pacific & St. Paul)", "streetName": "Pacific Avenue", "validFromYear": 1923, "validToYear": 1977, "sourceId": "src-smu-1930-fairchild"}
            ],
            "corridor": "Pacific Avenue Rail Corridor",
            "neighborhood": "Main Street District",
            "geom_ref": ("van", "struct-medical-arts-building"),
            "contemporaryContext": "Occupied today by the 50-story Republic Center Tower II / Gables Republic Tower complex along Pacific Avenue.",
            "summary": "Iconic 19-story Gothic Revival cruciform medical skyscraper (Barglebaugh & Whitson, 1923) towering above Pacific Avenue after the T&P rail tracks were removed; demolished in 1977.",
            "temporal": tb("exact", 1923, 1977, 1922, 1923, 1977, 1977, "1923–1977"),
            "sources": ["src-smu-1930-fairchild", "src-smu-1945-usda", "src-dallas-municipal-archives", "src-tsha-handbook"],
            "tags": ["office", "vanished", "pacific-corridor"],
        },
        {
            "id": "place-dallas-news-1885",
            "name": "Dallas Morning News Building Site (801 Commerce Street)",
            "alternateNames": ["A.H. Belo Building", "The Dallas News", "Block 48"],
            "placeType": "building_site",
            "modernAddress": "801 Commerce St, Dallas, TX 75202",
            "historicalAddresses": [
                {"address": "195-205 Commerce St (pre-1911) / 801 Commerce St (The Dallas News)", "streetName": "Commerce Street", "blockNumber": "48", "validFromYear": 1885, "validToYear": 1949, "sourceId": "src-sanborn-1892-s07"}
            ],
            "corridor": "Commerce Street Hotel & Civic Corridor",
            "neighborhood": "West End",
            "geom_ref": ("van", "struct-dallas-news-1885"),
            "contemporaryContext": "Cleared in the late 20th century; site now sits adjacent to Bank of America Plaza's west parking and plaza edge.",
            "summary": "Headquarters of The Dallas Morning News from its founding in 1885, explicitly labeled 'THE DALLAS NEWS' on 1892 Sanborn Sheet 7 (Block 48) and expanded through 1921 Sheet 2 before Belo moved to Young Street in 1949.",
            "temporal": tb("exact", 1885, 1949, 1885, 1885, 1949, 1965, "1885–1949 (vacated)"),
            "sources": ["src-sanborn-1892-s07", "src-sanborn-1921-s02", "src-smu-1930-fairchild", "src-tsha-handbook"],
            "tags": ["commercial", "vanished", "west-end"],
        },
        {
            "id": "place-hotel-southland",
            "name": "Hotel Southland Site (1200–1204 Main Street)",
            "alternateNames": ["Southland Hotel", "Main & Murphy SE Corner", "Block 68"],
            "placeType": "building_site",
            "modernAddress": "1200 Main St, Dallas, TX 75202",
            "historicalAddresses": [
                {"address": "1200-1204 Main St (SE corner Main & Murphy, Block 68)", "streetName": "Main Street", "blockNumber": "68", "validFromYear": 1909, "validToYear": 1967, "sourceId": "src-sanborn-1921-s07"}
            ],
            "corridor": "Main Street Commercial Spine",
            "neighborhood": "Main Street District",
            "geom_ref": ("van", "struct-hotel-southland"),
            "contemporaryContext": "Occupied today by the 56-story Renaissance Tower / One Main Place office complex (1968–1974).",
            "summary": "Eight-story fireproof steel-frame downtown hotel detailed in the margin notes of 1921 Sanborn Sheet 7 ('Built 1909, steel frame protected with concrete'); razed in the late 1960s for One Main Place.",
            "temporal": tb("exact", 1909, 1967, 1909, 1909, 1966, 1968, "1909–ca. 1967"),
            "sources": ["src-sanborn-1921-s07", "src-smu-1930-fairchild", "src-smu-1945-usda"],
            "tags": ["hospitality", "vanished", "main-street"],
        },
        {
            "id": "place-gaston-building",
            "name": "Gaston Building Site (Commerce Street, Lamar to Poydras)",
            "alternateNames": ["W.H. Gaston Building"],
            "placeType": "building_site",
            "modernAddress": "900 Commerce St, Dallas, TX 75202",
            "historicalAddresses": [
                {"address": "Commerce St between S. Lamar & Poydras (Gaston Building)", "streetName": "Commerce Street", "validFromYear": 1887, "validToYear": 1925, "sourceId": "src-photo-smu-gcd-064-gaston-commerce-1910"}
            ],
            "corridor": "Commerce Street Hotel & Civic Corridor",
            "neighborhood": "West End",
            "geom_ref": ("van", "struct-gaston-building"),
            "contemporaryContext": "Replaced by later 20th-century downtown commercial development near Bank of America Plaza.",
            "summary": "Victorian commercial office block photographed on April 20, 1910 (SMU GCD #64) housing the L.A. Wilson Land Loan Investment Co. and verified via the 1910 Dallas City Directory.",
            "temporal": tb("approx", 1887, 1925, 1885, 1890, 1922, 1935, "ca. 1887–1925"),
            "sources": ["src-photo-smu-gcd-064-gaston-commerce-1910", "src-worley-dir-1910", "src-sanborn-1921-s1c"],
            "tags": ["commercial", "office", "vanished"],
        },
        {
            "id": "place-union-terminal-roundhouse",
            "name": "Union Terminal Coach Yard & Engine House Site",
            "alternateNames": ["Reunion Rail Yard", "Union Station Coach Yards"],
            "placeType": "depot_site",
            "modernAddress": "300 Reunion Blvd, Dallas, TX 75207",
            "historicalAddresses": [
                {"address": "West of Union Station along Trinity rail corridor", "streetName": "Houston Street", "validFromYear": 1916, "validToYear": 1969, "sourceId": "src-smu-1930-fairchild"}
            ],
            "corridor": "Houston Street / Courthouse & Rail Edge",
            "neighborhood": "Reunion District",
            "geom_ref": ("van", "struct-union-terminal-roundhouse"),
            "contemporaryContext": "Redeveloped in 1978 for Reunion Tower, Hyatt Regency Dallas, and Reunion Park alongside the narrowed TRE/Amtrak rail corridor.",
            "summary": "Extensive passenger coach-servicing yard and engine facilities directly west of Union Station, sharply visible in the 1930 Fairchild aerial, 1945 USDA aerial, and 1958 USGS topo before passenger rail declined in 1969.",
            "temporal": tb("exact", 1916, 1969, 1916, 1916, 1968, 1975, "1916–ca. 1969"),
            "sources": ["src-sanborn-1921-s1c", "src-smu-1930-fairchild", "src-smu-1945-usda", "src-usgs-1958-dallas-24k"],
            "tags": ["rail_transport", "industrial", "vanished"],
        },
    ]

    for pdef in PLACE_DEFS:
        kind, key = pdef["geom_ref"]
        if kind == "surv":
            g = surv[key]["geometry"]
            c = surv[key]["centroid"]
        elif kind == "van":
            g = van[key]["geometry"]
            c = van[key]["centroid"]
        else:
            g = extracted["dealey_plaza"]["geometry"]
            c = extracted["dealey_plaza"]["centroid"]
        places.append({
            "id": pdef["id"],
            "name": pdef["name"],
            "alternateNames": pdef["alternateNames"],
            "placeType": pdef["placeType"],
            "modernAddress": pdef["modernAddress"],
            "historicalAddresses": pdef["historicalAddresses"],
            "corridor": pdef["corridor"],
            "neighborhood": pdef["neighborhood"],
            "geometry": g,
            "centroid": c,
            "contemporaryContext": pdef["contemporaryContext"],
            "summary": pdef["summary"],
            "temporalBounds": pdef["temporal"],
            "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": pdef["sources"],
            "tags": pdef["tags"],
        })

    # Add 6 clean contemporary contextual sector Places for the 130 OSM downtown contextual buildings
    CTX_SECTORS = [
        ("place-ctx-west-end", "West End Historic Warehouse District (Contemporary Survey)", [-96.8065, 32.7815], "West End"),
        ("place-ctx-main-core", "Main Street Commercial Core (Contemporary Survey)", [-96.8005, 32.7805], "Main Street District"),
        ("place-ctx-arts-north", "North Downtown & Pacific Corridor (Contemporary Survey)", [-96.7985, 32.7842], "Arts / North Downtown"),
        ("place-ctx-harwood-east", "East Downtown & Harwood Corridor (Contemporary Survey)", [-96.7935, 32.7812], "East Downtown"),
        ("place-ctx-civic-south", "Civic Center & Young Street Corridor (Contemporary Survey)", [-96.7985, 32.7768], "Civic Center"),
        ("place-ctx-reunion-west", "Reunion & Courthouse South Sector (Contemporary Survey)", [-96.8060, 32.7765], "Reunion District"),
    ]
    for pid, pname, pcent, neigh in CTX_SECTORS:
        places.append({
            "id": pid,
            "name": pname,
            "alternateNames": [],
            "placeType": "district",
            "historicalAddresses": [],
            "neighborhood": neigh,
            "geometry": {"type": "Point", "coordinates": pcent},
            "centroid": pcent,
            "contemporaryContext": f"Contemporary OpenStreetMap building massing sector in {neigh} providing architectural scale and present-day comparison context.",
            "summary": f"Contemporary 2026 OpenStreetMap building footprint context group for {neigh}.",
            "temporalBounds": tb("approx", 2026, 2026, None, None, None, None, "2026 survey"),
            "confidence": conf("contemporary_survey", "footprint_verified", "year_documented", "documented_single_source"),
            "reviewStatus": "reviewed",
            "sourceIds": ["src-osm-2026-buildings"],
            "tags": ["contemporary-baseline", "osm-context"],
        })

    def assign_ctx_sector(lon: float, lat: float) -> str:
        if lon < -96.8035 and lat >= 32.7785:
            return "place-ctx-west-end"
        if lon < -96.8035 and lat < 32.7785:
            return "place-ctx-reunion-west"
        if lat >= 32.7828:
            return "place-ctx-arts-north"
        if lon >= -96.7955:
            return "place-ctx-harwood-east"
        if lat < 32.7785:
            return "place-ctx-civic-south"
        return "place-ctx-main-core"

    # -------------------------------------------------------------------------
    # 5. ALL 40 CURATED HISTORIC STRUCTURES (20 VANISHED + 20 SURVIVING/ALTERED)
    # -------------------------------------------------------------------------
    CURATED_STRUCTURES: list[dict[str, Any]] = [
        # --- 20 VANISHED HISTORIC STRUCTURES ---
        {
            "id": "struct-fourth-courthouse",
            "placeId": "place-courthouse-square",
            "name": "Fourth Dallas County Courthouse (1872)",
            "alternateNames": ["1872 Limestone Courthouse"],
            "status": "vanished",
            "geom_src": ("van", "struct-fourth-courthouse"),
            "stories": 2,
            "height": 14.5,
            "heightNote": "2 stories + cupola × schematic 19th-century stone courthouse estimate (~14.5 m) derived from SMU GCD #1 photograph (ca. 1872).",
            "material": "White Texas limestone",
            "uses": ["County courthouse", "Civic administration"],
            "cat": "civic",
            "style": "Italianate / Second Empire",
            "architect": "Unknown (Dallas County Commission)",
            "summary": "Two-story limestone Dallas County courthouse completed in 1871–1872 on Courthouse Square, photographed by Stamper & Paxton before being destroyed by fire in February 1880.",
            "temporal": tb("exact", 1872, 1880, 1871, 1872, 1880, 1880, "1872–1880"),
            "obs_epochs": [],  # Predates 1892 Sanborn; documented by 1872 photo & archives
            "sources": ["src-photo-smu-gcd-001-courthouse-1872", "src-thc-nrhp", "src-tsha-handbook"],
            "demolitionNote": "Destroyed by fire in February 1880; succeeded by the Fifth Courthouse (1881, burned 1890) and 1892 Old Red Courthouse.",
            "replacement": "Fifth Dallas County Courthouse (1881) and Old Red Courthouse (1892)",
            "claim_sheet": "sanborn_1921_s1c",
            "claim_text": "SMU DeGolyer archival photograph GCD #1 documents the 1871–1872 limestone Fourth Dallas County Courthouse standing on Courthouse Square prior to its 1880 fire.",
        },
        {
            "id": "struct-old-city-hall-1889",
            "placeId": "place-adolphus-site",
            "name": "Old Dallas City Hall (1889)",
            "alternateNames": ["1889 Municipal Building", "Commerce & Akard City Hall"],
            "status": "vanished",
            "geom_src": ("van", "struct-old-city-hall-1889"),
            "stories": 4,
            "height": 22.0,
            "heightNote": "4 stories + mansard roof & clock tower (~22 m schematic estimate from 1905 Sanborn Sheet 106 masonry notation and archival views).",
            "material": "Brick and sandstone trim",
            "uses": ["City Hall", "Municipal offices", "Central Fire Station"],
            "cat": "civic",
            "style": "Second Empire / Victorian Gothic",
            "architect": "H.A. Overbeck (attributed)",
            "summary": "Dallas's brick-and-stone 1889 City Hall and adjacent fire station occupying the NW corner of Commerce & S. Akard (Block 70 on 1905 Sanborn Sheet 106); demolished in 1910 to clear the block for the Adolphus Hotel.",
            "temporal": tb("exact", 1889, 1910, 1888, 1889, 1910, 1910, "1889–1910"),
            "obs_epochs": [1905],
            "sources": ["src-sanborn-1905-s106", "src-dallas-municipal-archives", "src-tsha-handbook"],
            "demolitionNote": "Sold by the City of Dallas and demolished in 1910 to make way for Adolphus Busch's hotel; municipal offices moved to the 1914 Municipal Building on Harwood.",
            "replacement": "The Adolphus Hotel (1912)",
            "claim_sheet": "sanborn_1905_s106",
            "claim_text": "1905 Sanborn Sheet 106 (Block 70) maps 'CITY HALL' and its adjacent 'FIRE STATION' at the NW corner of Commerce & S. Akard Streets.",
        },
        {
            "id": "struct-oriental-hotel",
            "placeId": "place-oriental-baker-site",
            "name": "Oriental Hotel (1893)",
            "alternateNames": ["The Oriental"],
            "status": "vanished",
            "geom_src": ("van", "struct-oriental-hotel"),
            "stories": 6,
            "height": 29.0,
            "heightNote": "6 stories + corner turrets (~29 m schematic estimate from 1905 Sanborn Sheet 107, 1921 Sheet 8, and 1908 postcard SMU GCD #44).",
            "material": "Red brick and sandstone",
            "uses": ["Grand hotel", "Dining room", "Billiards & salons"],
            "cat": "hospitality",
            "style": "Richardsonian Romanesque / Queen Anne",
            "architect": "Isaac S. Taylor",
            "summary": "Celebrated 6-story red-brick luxury hotel at the SE corner of Commerce & S. Akard (Block 78), mapped in full detail on both 1905 Sheet 107 and 1921 Sheet 8 and photographed in 1908 (SMU GCD #44).",
            "temporal": tb("exact", 1893, 1924, 1890, 1893, 1924, 1924, "1893–1924"),
            "obs_epochs": [1905, 1921],
            "sources": ["src-sanborn-1905-s107", "src-sanborn-1921-s08", "src-photo-smu-gcd-044-oriental-hotel-1908", "src-photo-smu-gcd-084-dallas-skyline-1914", "src-tsha-handbook"],
            "demolitionNote": "Closed and demolished in 1924 by T.B. Baker to build the larger 17-story Baker Hotel on the same parcel.",
            "replacement": "Baker Hotel (1925)",
            "claim_sheet": "sanborn_1905_s107",
            "claim_text": "1905 Sanborn Sheet 107 and 1921 Sheet 8 (Block 78) map the 6-story Oriental Hotel spanning the SE corner of Commerce & S. Akard from Commerce to Jackson.",
        },
        {
            "id": "struct-baker-hotel",
            "placeId": "place-oriental-baker-site",
            "name": "Baker Hotel (1925)",
            "alternateNames": ["The Baker"],
            "status": "vanished",
            "geom_src": ("van", "struct-baker-hotel"),
            "stories": 17,
            "height": 77.7,
            "heightNote": "Documented architectural height of 77.7 m (255 ft, 17 stories + rooftop Peacock Terrace) from Dallas Municipal Archives & TSHA records.",
            "material": "Steel frame, limestone & brick",
            "uses": ["Grand convention hotel", "Ballroom & rooftop terrace"],
            "cat": "hospitality",
            "style": "Beaux-Arts / Classical Revival",
            "architect": "Preston J. Bradshaw",
            "summary": "700-room convention hotel erected in 1925 on the Oriental Hotel's site directly across Akard from its rival the Adolphus; captured in the 1930 & 1945 aerials and famously imploded on June 29, 1980.",
            "temporal": tb("exact", 1925, 1980, 1924, 1925, 1980, 1980, "1925–1980"),
            "obs_epochs": [1930, 1945],
            "sources": ["src-smu-1930-fairchild", "src-smu-1945-usda", "src-photo-wiki-adolphus-baker-1970s", "src-photo-wiki-baker-hotel-demolition", "src-dallas-municipal-archives", "src-tsha-handbook"],
            "demolitionNote": "Imploded with explosives on June 29, 1980 (documented in Wikimedia archival photograph) to build Southwestern Bell / One AT&T Plaza.",
            "replacement": "One AT&T Plaza / Whitacre Tower (1984)",
            "claim_sheet": "dallas_1930_fairchild",
            "claim_text": "The October 1930 Fairchild aerial captures the 17-story Baker Hotel's U-shaped light courts standing at the SE corner of Commerce & Akard directly opposite the Adolphus.",
        },
        {
            "id": "struct-praetorian-building",
            "placeId": "place-praetorian-building",
            "name": "Praetorian Building (1909)",
            "alternateNames": ["Stone Place Tower", "First Skyscraper in Texas"],
            "status": "vanished",
            "geom_src": ("van", "struct-praetorian-building"),
            "stories": 15,
            "height": 58.0,
            "heightNote": "Documented height ~58 m (190 ft, 15 stories) from Dallas Municipal Archives and 1921 Sanborn Sheet 8 structural notes.",
            "material": "Steel frame, brick & terra-cotta",
            "uses": ["Insurance headquarters", "Commercial offices", "Ground-floor retail"],
            "cat": "office",
            "style": "Chicago School / Neo-Classical (altered 1961)",
            "architect": "C.W. Bulger & Son",
            "summary": "Completed in 1909 for the Praetorian Mutual Life Insurance Company at 1607 Main St (NE corner of Main & Stone, Block 76½ on 1921 Sheet 8); widely recognized as the first steel-frame skyscraper in Texas.",
            "temporal": tb("exact", 1909, 2013, 1907, 1909, 2013, 2013, "1909–2013"),
            "obs_epochs": [1921, 1930, 1945],
            "sources": ["src-sanborn-1921-s08", "src-photo-smu-gcd-084-dallas-skyline-1914", "src-smu-1930-fairchild", "src-smu-1945-usda", "src-dallas-municipal-archives"],
            "demolitionNote": "Slipcovered in 1961 and demolished in 2013 after structural deterioration ended preservation bids.",
            "replacement": "Forty Five Ten / Contemporary Main Street retail (2016)",
            "claim_sheet": "sanborn_1921_s08",
            "claim_text": "1921 Sanborn Sheet 8 (Block 76½) maps 'PRAETORIAN BLDG.' at 1601–1609 Main Street with margin construction notes documenting its fireproof steel frame.",
        },
        {
            "id": "struct-carnegie-library",
            "placeId": "place-carnegie-statler-site",
            "name": "Carnegie Dallas Public Library (1901)",
            "alternateNames": ["Dallas Public Library (1901)"],
            "status": "vanished",
            "geom_src": ("van", "struct-carnegie-library"),
            "stories": 2,
            "height": 13.0,
            "heightNote": "2 stories + raised basement (~13 m schematic estimate from 1905 Sanborn Sheet 108 & 1921 Sheet 11 masonry notations).",
            "material": "Brick, stone trim & tile roof",
            "uses": ["Public library", "Art gallery", "Civic auditorium"],
            "cat": "civic",
            "style": "Beaux-Arts",
            "architect": "M.R. Sanguinet",
            "summary": "Dallas's first free public library, funded by a $50,000 Andrew Carnegie grant and opened October 30, 1901; mapped directly on 1905 Sheet 108 and 1921 Sheet 11 at the SW corner of Commerce & S. Harwood (Block 97).",
            "temporal": tb("exact", 1901, 1954, 1900, 1901, 1954, 1954, "1901–1954"),
            "obs_epochs": [1905, 1921, 1930, 1945],
            "sources": ["src-sanborn-1905-s108", "src-sanborn-1921-s11", "src-smu-1930-fairchild", "src-smu-1945-usda", "src-dallas-municipal-archives"],
            "demolitionNote": "Demolished in 1954 to build the Modernist 1955 Dallas Public Library (and adjacent Statler Hilton block redevelopment).",
            "replacement": "1955 Dallas Public Library / Statler Block Plaza",
            "claim_sheet": "sanborn_1905_s108",
            "claim_text": "1905 Sanborn Sheet 108 and 1921 Sheet 11 (Block 97) explicitly label 'DALLAS PUBLIC LIBRARY' at the SW corner of Commerce & S. Harwood Streets.",
        },
        {
            "id": "struct-old-federal-post-office",
            "placeId": "place-mercantile-post-office-site",
            "name": "Old Federal Building & U.S. Post Office (1888)",
            "alternateNames": ["Dallas Post Office & Federal Courthouse (1888)"],
            "status": "vanished",
            "geom_src": ("van", "struct-old-federal-post-office"),
            "stories": 3,
            "height": 24.0,
            "heightNote": "3 tall masonry stories + central clock tower (~24 m schematic estimate from SMU GCD #63 photo & 1905 Sanborn Sheet 108 blue stone notation).",
            "material": "Cut limestone & sandstone",
            "uses": ["U.S. Post Office", "Federal courthouse", "Customs & revenue offices"],
            "cat": "civic",
            "style": "Romanesque Revival / Chateauesque",
            "architect": "Mifflin E. Bell / Will A. Freret (U.S. Supervising Architect)",
            "summary": "Monumental stone U.S. Post Office and Federal Courthouse built in 1888 (enlarged 1906) occupying the east side of Ervay between Commerce & Main (Block 96 on 1905 Sheet 108 & 1921 Sheet 11); photographed ca. 1906 in SMU GCD #63.",
            "temporal": tb("exact", 1888, 1939, 1885, 1888, 1939, 1939, "1888–1939"),
            "obs_epochs": [1905, 1921, 1930],
            "sources": ["src-sanborn-1905-s108", "src-sanborn-1921-s11", "src-photo-smu-gcd-063-federal-post-office-1906", "src-smu-1930-fairchild", "src-dallas-municipal-archives"],
            "demolitionNote": "Vacated when the new Bryan Street Post Office opened in 1930 and demolished in 1939 to erect the Mercantile National Bank tower.",
            "replacement": "Mercantile National Bank Building (1943)",
            "claim_sheet": "sanborn_1905_s108",
            "claim_text": "1905 Sanborn Sheet 108 (Block 96) renders the stone 'U.S. POST OFFICE' in Sanborn blue ink spanning Ervay Street between Commerce and Main.",
        },
        {
            "id": "struct-grand-windsor-hotel",
            "placeId": "place-grand-windsor-hotel",
            "name": "Grand Windsor Hotel (1874)",
            "alternateNames": ["Windsor Hotel"],
            "status": "vanished",
            "geom_src": ("van", "struct-grand-windsor-hotel"),
            "stories": 4,
            "height": 17.5,
            "heightNote": "4 stories × 4.4 m commercial hotel estimate (~17.5 m schematic estimate from 1892 Sanborn Sheet 7 notation).",
            "material": "Brick and stone facade",
            "uses": ["Grand hotel", "Dining house", "Commercial storefronts"],
            "cat": "hospitality",
            "style": "Victorian Italianate",
            "architect": "Unknown",
            "summary": "Largest 19th-century hotel in Dallas before the Oriental opened; mapped across the south half of Block 41 on 1892 Sanborn Sheet 7 ('GRAND WINDSOR HOTEL' with rear dining house) along Commerce between Market and Austin.",
            "temporal": tb("approx", 1892, 1909, 1874, 1882, 1908, 1910, "1874–ca. 1909"),
            "obs_epochs": [1892],
            "sources": ["src-sanborn-1892-s07", "src-worley-dir-1901", "src-tsha-handbook"],
            "demolitionNote": "Superseded by newer downtown hotels and demolished around 1909; replaced by commercial buildings on 1921 Sanborn Sheet 2.",
            "replacement": "Early-20th-century commercial warehouses on Commerce St",
            "claim_sheet": "sanborn_1892_s07",
            "claim_text": "1892 Sanborn Sheet 7 (Block 41) labels 'GRAND WINDSOR HOTEL' and its interior dining hall along Commerce Street between Market and Austin.",
        },
        {
            "id": "struct-dallas-opera-house",
            "placeId": "place-dallas-opera-house",
            "name": "Dallas Opera House (1883)",
            "alternateNames": ["New Dallas Opera House (1901 rebuild)"],
            "status": "vanished",
            "geom_src": ("van", "struct-dallas-opera-house"),
            "stories": 3,
            "height": 16.0,
            "heightNote": "3 stories + stage fly loft (~16 m schematic estimate from 1892 Sanborn Sheet 7 & ca. 1910 postcard SMU GCD #43).",
            "material": "Brick masonry",
            "uses": ["Opera house", "Live theater", "Civic performances"],
            "cat": "entertainment",
            "style": "Victorian Classical Revival",
            "architect": "J. Riely Gordon (1901 rebuild)",
            "summary": "Dallas's premier turn-of-the-century performing arts hall at the SW corner of Commerce & Austin (Block 42 on 1892 Sheet 7); burned in 1901, rebuilt immediately, photographed ca. 1910 (SMU GCD #43), and demolished in 1921.",
            "temporal": tb("exact", 1883, 1921, 1883, 1883, 1921, 1921, "1883–1921"),
            "obs_epochs": [1892, 1905],
            "sources": ["src-sanborn-1892-s07", "src-photo-smu-gcd-043-opera-house-block-1910", "src-tsha-handbook"],
            "demolitionNote": "Demolished in 1921 as entertainment shifted east to Elm Street Theater Row; 1921 Sheet 2 shows commercial replacement on Block 42.",
            "replacement": "Commercial retail buildings at Commerce & Austin",
            "claim_sheet": "sanborn_1892_s07",
            "claim_text": "1892 Sanborn Sheet 7 (Block 42) maps 'DALLAS OPERA HO.' with auditorium, gallery, and stage loft at the SW corner of Commerce & S. Austin Streets.",
        },
        {
            "id": "struct-old-majestic-1905",
            "placeId": "place-titche-old-majestic-site",
            "name": "Original Majestic Theatre (Vaudeville, 1905)",
            "alternateNames": ["First Majestic Theatre", "Hoblitzelle Vaudeville House"],
            "status": "vanished",
            "geom_src": ("van", "struct-old-majestic-1905"),
            "stories": 3,
            "height": 15.0,
            "heightNote": "3-story masonry theater auditorium & stage loft (~15 m schematic estimate from 1921 Sanborn Sheet 11 notation).",
            "material": "Brick masonry",
            "uses": ["Vaudeville theater", "Live entertainment"],
            "cat": "entertainment",
            "style": "Early 20th-Century Theater Masonry",
            "architect": "Unknown",
            "summary": "Karl Hoblitzelle's original 1905 vaudeville theater explicitly labeled 'MAJESTIC THEATRE (VAUDEVILLE)' at the SE corner of Elm & N. St. Paul (Block 107) on 1921 Sanborn Sheet 11; demolished in 1929 for Titche-Goettinger's flagship store.",
            "temporal": tb("exact", 1905, 1929, 1905, 1905, 1928, 1929, "1905–1929"),
            "obs_epochs": [1921],
            "sources": ["src-sanborn-1921-s11", "src-tsha-handbook"],
            "demolitionNote": "Superseded when the grand 1921 Majestic Theatre opened across Elm Street; demolished in 1929 to build the Titche-Goettinger Department Store.",
            "replacement": "Titche-Goettinger Department Store Building (1929)",
            "claim_sheet": "sanborn_1921_s11",
            "claim_text": "1921 Sanborn Sheet 11 (Block 107) explicitly records 'MAJESTIC THEATRE (VAUDEVILLE)' with stage, scenery loft, and balcony at the SE corner of Elm & N. St. Paul.",
        },
        {
            "id": "struct-palace-theatre",
            "placeId": "place-palace-theatre",
            "name": "Palace Theatre (1921)",
            "alternateNames": ["Dallas Palace Theatre"],
            "status": "vanished",
            "geom_src": ("van", "struct-palace-theatre"),
            "stories": 4,
            "height": 21.0,
            "heightNote": "4-story equivalent auditorium & terra-cotta facade (~21 m schematic estimate from archival elevations & 1930 aerial).",
            "material": "Steel frame, glazed terra-cotta & brick",
            "uses": ["Movie palace", "Live stage shows"],
            "cat": "entertainment",
            "style": "Spanish Baroque / Renaissance Revival",
            "architect": "Thomas W. Lamb",
            "summary": "2,500-seat Elm Street movie palace designed by Thomas W. Lamb and opened June 11, 1921; stood alongside the Majestic, Melba, and Rialto until demolished in 1970.",
            "temporal": tb("exact", 1921, 1970, 1920, 1921, 1970, 1970, "1921–1970"),
            "obs_epochs": [1930, 1945],
            "sources": ["src-smu-1930-fairchild", "src-smu-1945-usda", "src-dallas-municipal-archives", "src-tsha-handbook"],
            "demolitionNote": "Closed in January 1970 and demolished later that year to clear the block for the First International Building (now Santander Tower).",
            "replacement": "First International Building / Santander Tower (1974)",
            "claim_sheet": "dallas_1930_fairchild",
            "claim_text": "The 1930 Fairchild aerial shows the deep auditorium mass of the 1921 Palace Theatre on the north side of Elm Street just west of Ervay.",
        },
        {
            "id": "struct-melba-theatre",
            "placeId": "place-melba-theatre",
            "name": "Melba Theatre (1922)",
            "alternateNames": ["Hope Theatre", "Capri Theatre"],
            "status": "vanished",
            "geom_src": ("van", "struct-melba-theatre"),
            "stories": 3,
            "height": 17.0,
            "heightNote": "3-story equivalent theater auditorium (~17 m schematic estimate from Theater Row archival dimensions).",
            "material": "Steel frame & brick masonry",
            "uses": ["Cinema", "Cinerama showcase theater"],
            "cat": "entertainment",
            "style": "Neo-Classical / Mid-Century Remodel",
            "architect": "John Eberson (attributed)",
            "summary": "1,800-seat Elm Street cinema opened in 1922 directly west of the Majestic Theatre; operated as the Melba and later the Capri Cinerama before demolition in 1973.",
            "temporal": tb("exact", 1922, 1973, 1922, 1922, 1973, 1973, "1922–1973"),
            "obs_epochs": [1930, 1945],
            "sources": ["src-smu-1930-fairchild", "src-smu-1945-usda", "src-dallas-municipal-archives"],
            "demolitionNote": "Demolished in 1973 during the contraction of downtown Theater Row, leaving the adjacent Majestic Theatre as the sole survivor.",
            "replacement": "Parking structure and commercial frontage at 1913 Elm St",
            "claim_sheet": "dallas_1930_fairchild",
            "claim_text": "The 1930 Fairchild aerial captures the Melba Theatre immediately adjacent to the Majestic Theatre along the 1900 block of Elm Street.",
        },
        {
            "id": "struct-old-mill-theatre",
            "placeId": "place-old-mill-theatre",
            "name": "Old Mill / Rialto Theatre (1913)",
            "alternateNames": ["Rialto Theatre"],
            "status": "vanished",
            "geom_src": ("van", "struct-old-mill-theatre"),
            "stories": 3,
            "height": 14.5,
            "heightNote": "3-story equivalent commercial theater facade (~14.5 m schematic estimate from 1921 Sanborn overview & 1930 aerial).",
            "material": "Brick and stucco",
            "uses": ["Silent cinema", "Motion picture theater"],
            "cat": "entertainment",
            "style": "Picturesque / Art Deco remodel (1930s)",
            "architect": "Unknown",
            "summary": "Early silent-film landmark opened in 1913 at 1525 Elm St (famed for its windmill facade, later modernized as the Rialto); anchored the western stretch of Theater Row until demolished in 1955.",
            "temporal": tb("exact", 1913, 1955, 1913, 1913, 1955, 1955, "1913–1955"),
            "obs_epochs": [1921, 1930, 1945],
            "sources": ["src-sanborn-1921-s1c", "src-smu-1930-fairchild", "src-dallas-municipal-archives"],
            "demolitionNote": "Demolished in 1955 for downtown office/retail redevelopment.",
            "replacement": "Mid-century office and retail frontage on 1500 block of Elm St",
            "claim_sheet": "dallas_1930_fairchild",
            "claim_text": "Visible along the north side of the 1500 block of Elm Street in the 1930 Fairchild aerial as part of Dallas's continuous Theater Row.",
        },
        {
            "id": "struct-medical-arts-building",
            "placeId": "place-medical-arts-building",
            "name": "Medical Arts Building (1923)",
            "alternateNames": ["Dallas Medical Arts Tower"],
            "status": "vanished",
            "geom_src": ("van", "struct-medical-arts-building"),
            "stories": 19,
            "height": 77.0,
            "heightNote": "Documented 19-story height ~77 m (252 ft) from Dallas Municipal Archives and TSHA records.",
            "material": "Reinforced concrete, white terra-cotta & brick",
            "uses": ["Physicians' offices", "Hospital floors", "Medical laboratories"],
            "cat": "office",
            "style": "Neo-Gothic Revival (Cruciform Plan)",
            "architect": "Barglebaugh & Whitson",
            "summary": "Groundbreaking 19-story cruciform-plan medical skyscraper opened in 1923 on Pacific Avenue at St. Paul immediately after the Texas & Pacific tracks were removed; demolished in 1977.",
            "temporal": tb("exact", 1923, 1977, 1922, 1923, 1977, 1977, "1923–1977"),
            "obs_epochs": [1930, 1945],
            "sources": ["src-smu-1930-fairchild", "src-smu-1945-usda", "src-dallas-municipal-archives", "src-tsha-handbook"],
            "demolitionNote": "Demolished in 1977 to make room for the 50-story Republic Center Tower II.",
            "replacement": "Republic Center Tower II (1980)",
            "claim_sheet": "dallas_1930_fairchild",
            "claim_text": "The October 1930 Fairchild aerial clearly reveals the cruciform white tower of the 1923 Medical Arts Building rising above Pacific Avenue and St. Paul.",
        },
        {
            "id": "struct-dallas-news-1885",
            "placeId": "place-dallas-news-1885",
            "name": "Dallas Morning News / A.H. Belo Building (1885)",
            "alternateNames": ["The Dallas News Plant"],
            "status": "vanished",
            "geom_src": ("van", "struct-dallas-news-1885"),
            "stories": 3,
            "height": 14.0,
            "heightNote": "3 stories × 4.6 m pressroom/office estimate (~14 m schematic estimate from 1892 Sanborn Sheet 7 & 1921 Sheet 2).",
            "material": "Brick masonry & heavy timber/concrete pressroom",
            "uses": ["Newspaper editorial offices", "Printing press plant"],
            "cat": "commercial",
            "style": "Victorian Commercial Brick",
            "architect": "Unknown",
            "summary": "Original downtown publishing plant of The Dallas Morning News (founded October 1, 1885 by A.H. Belo & Co.), explicitly labeled 'THE DALLAS NEWS' on 1892 Sanborn Sheet 7 (Block 48) and expanded on 1921 Sheet 2.",
            "temporal": tb("exact", 1885, 1949, 1885, 1885, 1949, 1965, "1885–1949"),
            "obs_epochs": [1892, 1921, 1930, 1945],
            "sources": ["src-sanborn-1892-s07", "src-sanborn-1921-s02", "src-smu-1930-fairchild", "src-tsha-handbook"],
            "demolitionNote": "Vacated in 1949 when The Dallas Morning News opened its new Young Street facility; original Commerce Street plant later cleared.",
            "replacement": "Modern downtown commercial/parking parcel west of Bank of America Plaza",
            "claim_sheet": "sanborn_1892_s07",
            "claim_text": "1892 Sanborn Sheet 7 (Block 48) explicitly labels '\"THE DALLAS NEWS\"' on the north side of Commerce Street west of S. Lamar.",
        },
        {
            "id": "struct-gcsf-freight-depot",
            "placeId": "place-santa-fe-murphy-site",
            "name": "Gulf, Colorado & Santa Fe Freight Depot (1887)",
            "alternateNames": ["Santa Fe Freight & Express Depot (Murphy St)"],
            "status": "vanished",
            "geom_src": ("van", "struct-gcsf-freight-depot"),
            "stories": 2,
            "height": 9.5,
            "heightNote": "1–2 story brick freight house and covered platform (~9.5 m schematic estimate from 1905 Sanborn Sheet 106).",
            "material": "Brick freight house & timber loading sheds",
            "uses": ["Railroad freight depot", "Express cargo handling"],
            "cat": "rail_transport",
            "style": "Railroad Utilitarian Brick",
            "architect": "GC&SF Engineering Department",
            "summary": "Brick freight and express terminal mapped on 1905 Sanborn Sheet 106 (Block 63) along S. Murphy Street with active railroad spur tracks entering directly off Commerce; replaced in 1924 by the 10-story Santa Fe Terminal Building.",
            "temporal": tb("exact", 1887, 1923, 1882, 1887, 1922, 1924, "1887–1923"),
            "obs_epochs": [1905],
            "sources": ["src-sanborn-1905-s106", "src-sanborn-1921-s07", "src-tsha-handbook"],
            "demolitionNote": "Cleared in the early 1920s (shown partially converted to auto parking on 1921 Sheet 7) and replaced by the 1924 Santa Fe Terminal complex.",
            "replacement": "Santa Fe Terminal Building No. 1 (1924)",
            "claim_sheet": "sanborn_1905_s106",
            "claim_text": "1905 Sanborn Sheet 106 (Block 63) depicts 'GULF, COLORADO & SANTA FE DEPOT — FREIGHT & EXPRESS OFFICE' straddling dual rail tracks along S. Murphy Street.",
        },
        {
            "id": "struct-hotel-southland",
            "placeId": "place-hotel-southland",
            "name": "Hotel Southland (1909)",
            "alternateNames": ["Southland Hotel"],
            "status": "vanished",
            "geom_src": ("van", "struct-hotel-southland"),
            "stories": 8,
            "height": 33.0,
            "heightNote": "8 stories × 4.1 m fireproof hotel estimate (~33 m schematic estimate from 1921 Sanborn Sheet 7 margin engineering note).",
            "material": "Fireproof steel frame, concrete & brick",
            "uses": ["Downtown hotel", "Ground-floor commercial"],
            "cat": "hospitality",
            "style": "Early 20th-Century Commercial Classical",
            "architect": "Lang & Witchell",
            "summary": "Eight-story fireproof steel-frame hotel built in 1909 at 1200–1204 Main Street (SE corner Main & Murphy, Block 68), explicitly documented in 1921 Sanborn Sheet 7 margin notes and demolished ca. 1967 for One Main Place.",
            "temporal": tb("exact", 1909, 1967, 1909, 1909, 1966, 1968, "1909–ca. 1967"),
            "obs_epochs": [1921, 1930, 1945],
            "sources": ["src-sanborn-1921-s07", "src-smu-1930-fairchild", "src-smu-1945-usda"],
            "demolitionNote": "Demolished in the late 1960s during block clearance for One Main Place / Renaissance Tower.",
            "replacement": "One Main Place / Renaissance Tower block",
            "claim_sheet": "sanborn_1921_s07",
            "claim_text": "Re-georeferenced 1921 Sanborn Sheet 7 (Block 68) maps 'HOTEL SOUTHLAND' at 1200–1204 Main Street with detailed fireproof steel-frame margin notes ('Built 1909').",
        },
        {
            "id": "struct-cumberland-church-1905",
            "placeId": "place-hilton-cumberland-site",
            "name": "First Cumberland Presbyterian Church (1890s)",
            "alternateNames": ["1st Cumberland Presbyterian Church"],
            "status": "vanished",
            "geom_src": ("van", "struct-cumberland-church-1905"),
            "stories": 2,
            "height": 14.0,
            "heightNote": "2-story church sanctuary & steeple (~14 m schematic estimate from 1905 Sanborn Sheet 108 frame/brick notation).",
            "material": "Timber frame & brick veneer",
            "uses": ["Church sanctuary"],
            "cat": "religious",
            "style": "Late Victorian Gothic",
            "architect": "Unknown",
            "summary": "Neighborhood sanctuary explicitly labeled '1ST CUMBERLAND PRESBYN CHURCH' on 1905 Sanborn Sheet 108 (Block 108, NW corner of Commerce & S. Harwood); replaced by an auto filling station by 1921 and by Conrad Hilton's first namesake hotel in 1925.",
            "temporal": tb("approx", 1905, 1919, 1890, 1905, 1915, 1921, "ca. 1895–1919"),
            "obs_epochs": [1905],
            "sources": ["src-sanborn-1905-s108", "src-sanborn-1921-s11"],
            "demolitionNote": "Gone by the 1921 Sanborn survey (Sheet 11 shows an auto filling station on the corner), shortly before the 1925 Dallas Hilton was erected.",
            "replacement": "Original Dallas Hilton (1925)",
            "claim_sheet": "sanborn_1905_s108",
            "claim_text": "1905 Sanborn Sheet 108 (Block 108) maps '1ST CUMBERLAND PRESBYN CHURCH' at the NW corner of Commerce & S. Harwood, directly across Commerce from the Carnegie Library.",
        },
        {
            "id": "struct-gaston-building",
            "placeId": "place-gaston-building",
            "name": "Gaston Building (1887)",
            "alternateNames": ["W.H. Gaston Commercial Block"],
            "status": "vanished",
            "geom_src": ("van", "struct-gaston-building"),
            "stories": 3,
            "height": 13.5,
            "heightNote": "3 stories × 4.5 m Victorian commercial height (~13.5 m schematic estimate from April 20, 1910 photograph SMU GCD #64).",
            "material": "Brick and ornamental stone",
            "uses": ["Commercial offices", "Land & loan agencies", "Street-level retail"],
            "cat": "commercial",
            "style": "Victorian Commercial",
            "architect": "Unknown",
            "summary": "Three-story commercial block on Commerce Street between S. Lamar and Poydras, photographed on April 20, 1910 (SMU GCD #64) with carriages and automobiles assembled outside L.A. Wilson Land Loan Investment Co.",
            "temporal": tb("approx", 1887, 1925, 1885, 1890, 1922, 1935, "ca. 1887–1925"),
            "obs_epochs": [1921],
            "sources": ["src-photo-smu-gcd-064-gaston-commerce-1910", "src-worley-dir-1910", "src-sanborn-1921-s1c"],
            "demolitionNote": "Replaced during subsequent 20th-century Commerce Street commercial redevelopment.",
            "replacement": "Mid-20th-century Commerce Street commercial buildings",
            "claim_sheet": "sanborn_1921_s1c",
            "claim_text": "SMU GCD #64 (dated April 20, 1910) and the 1910 Dallas City Directory place the Gaston Building and L.A. Wilson Land Loan Investment Co. on Commerce between Lamar and Poydras.",
        },
        {
            "id": "struct-union-terminal-roundhouse",
            "placeId": "place-union-terminal-roundhouse",
            "name": "Union Terminal Coach Yard & Engine House (1916)",
            "alternateNames": ["Union Station Engine & Coach Servicing Sheds"],
            "status": "vanished",
            "geom_src": ("van", "struct-union-terminal-roundhouse"),
            "stories": 1,
            "height": 10.0,
            "heightNote": "1 high-bay industrial railroad engine/coach shed (~10 m schematic estimate from 1930 & 1945 aerial footprints).",
            "material": "Steel truss, brick & corrugated iron",
            "uses": ["Locomotive servicing", "Passenger coach maintenance"],
            "cat": "rail_transport",
            "style": "Industrial Railroad Utility",
            "architect": "Union Terminal Co. Engineers",
            "summary": "Railroad coach-yard and locomotive-servicing facilities constructed in 1916 west of Union Station along the Trinity rail corridor; clearly visible in the 1930 Fairchild aerial, 1945 USDA aerial, and 1958 USGS topo.",
            "temporal": tb("exact", 1916, 1969, 1915, 1916, 1968, 1976, "1916–ca. 1969"),
            "obs_epochs": [1921, 1930, 1945],
            "sources": ["src-sanborn-1921-s1c", "src-smu-1930-fairchild", "src-smu-1945-usda", "src-usgs-1958-dallas-24k"],
            "demolitionNote": "Dismantled after intercity passenger trains ceased using Union Station in 1969; cleared for Reunion Tower and Hyatt Regency (1978).",
            "replacement": "Reunion Tower & Hyatt Regency Dallas (1978)",
            "claim_sheet": "dallas_1930_fairchild",
            "claim_text": "The 1930 Fairchild aerial documents Union Terminal's 10 parallel passenger platforms and adjacent coach/engine facilities immediately west of Houston Street.",
        },

        # --- 20 SURVIVING / ALTERED HISTORIC STRUCTURES ---
        {
            "id": "struct-old-red-courthouse",
            "placeId": "place-courthouse-square",
            "name": "Old Red Courthouse (1892 Dallas County Courthouse)",
            "alternateNames": ["Sixth Dallas County Courthouse", "Old Red Museum"],
            "status": "altered",
            "geom_src": ("surv", "struct-old-red-courthouse"),
            "stories": 4,
            "height": 42.0,
            "heightNote": "4 masonry stories + restored central clock tower (~42 m documented height; clock tower removed 1919 and reconstructed 2005–2007).",
            "material": "Pecos red sandstone & blue granite",
            "uses": ["County courthouse", "Civic museum"],
            "cat": "civic",
            "style": "Richardsonian Romanesque",
            "architect": "Max A. Orlopp Jr.",
            "summary": "Iconic 1892 Pecos red-sandstone courthouse at 100 S. Houston St; its original clock tower (visible in 1911 Houston Viaduct photo SMU GCD #72) was removed in 1919 and authentically reconstructed in 2007.",
            "temporal": tb("exact", 1892, 2026, 1890, 1892, None, None, "1892–present"),
            "obs_epochs": [1921, 1930, 1945, 2026],
            "sources": ["src-sanborn-1921-s1c", "src-smu-1930-fairchild", "src-smu-1945-usda", "src-photo-smu-gcd-072-houston-viaduct-1911", "src-photo-smu-gcd-084-dallas-skyline-1914", "src-thc-nrhp", "src-osm-2026-buildings"],
            "claim_sheet": "sanborn_1921_s1c",
            "claim_text": "1921 Sanborn Sheet 1c and the 1930 Fairchild aerial document the 1892 Old Red Courthouse anchoring Courthouse Square at Main, Commerce, and Houston.",
        },
        {
            "id": "struct-adolphus-hotel",
            "placeId": "place-adolphus-site",
            "name": "The Adolphus Hotel (1912)",
            "alternateNames": ["Adolphus Hotel & Annex"],
            "status": "altered",
            "geom_src": ("surv", "struct-adolphus-hotel"),
            "stories": 22,
            "height": 95.1,
            "heightNote": "Documented architectural height 95.1 m (312 ft, 22 stories) from NRHP / Dallas preservation records.",
            "material": "Steel frame, granite, brick & terra-cotta",
            "uses": ["Luxury hotel", "Grand ballroom & dining"],
            "cat": "hospitality",
            "style": "Beaux-Arts / Baroque Revival",
            "architect": "Barnett, Haynes & Barnett",
            "summary": "Built in 1912 by St. Louis brewer Adolphus Busch on the demolished 1889 City Hall corner, expanded with a 1918 West Annex (explicitly mapped on re-georeferenced 1921 Sanborn Sheet 7) and later additions.",
            "temporal": tb("exact", 1912, 2026, 1910, 1912, None, None, "1912–present"),
            "obs_epochs": [1921, 1930, 1945, 2026],
            "sources": ["src-sanborn-1921-s07", "src-photo-smu-gcd-084-dallas-skyline-1914", "src-smu-1930-fairchild", "src-photo-wiki-adolphus-baker-1970s", "src-photo-wiki-adolphus-hotel--dallas--texas", "src-thc-nrhp", "src-osm-2026-buildings"],
            "claim_sheet": "sanborn_1921_s07",
            "claim_text": "Re-georeferenced 1921 Sanborn Sheet 7 (Block 70) maps both 'THE ADOLPHUS (HOTEL)' (built 1912) and 'THE ADOLPHUS ANNEX (HOTEL)' (built 1917–1918) along 1309–1331 Commerce St.",
        },
        {
            "id": "struct-wilson-building",
            "placeId": "place-wilson-building",
            "name": "Wilson Building (1904)",
            "alternateNames": ["Wilson Building & 1911 Annex"],
            "status": "altered",
            "geom_src": ("surv", "struct-wilson-building"),
            "stories": 8,
            "height": 44.0,
            "heightNote": "8-story 1904 main block + 12-story 1911 Annex (~44 m documented cornice/annex height from NRHP & 1921 Sanborn Sheet 8 notes).",
            "material": "Steel frame, granite, brick & terra-cotta",
            "uses": ["Department store (Titche-Goettinger 1904–1929)", "Commercial offices", "Residential lofts"],
            "cat": "commercial",
            "style": "French Renaissance / Second Empire",
            "architect": "Sanguinet & Staats",
            "summary": "Constructed 1902–1904 (photographed during steel erection in SMU GCD #66), mapped on 1905 Sheet 7 before its 1911 12-story west Annex expanded the footprint across Block 76½ on 1921 Sheet 8.",
            "temporal": tb("exact", 1904, 2026, 1902, 1904, None, None, "1904–present"),
            "obs_epochs": [1905, 1921, 1930, 1945, 2026],
            "phase_overrides": {1905: "struct-wilson-building:1905"},
            "sources": ["src-photo-smu-gcd-066-wilson-bldg-construction-1902", "src-sanborn-1905-s07", "src-sanborn-1921-s08", "src-photo-wiki-dallas---wilson-building-01", "src-thc-nrhp", "src-osm-2026-buildings"],
            "claim_sheet": "sanborn_1921_s08",
            "claim_text": "1921 Sanborn Sheet 8 (Block 76½) maps the expanded 'WILSON BUILDING' and 'WILSON BLDG. ANNEX' housing 'TITCHE-GOETTINGER CO. DEPT. STORE' between Main and Elm.",
        },
        {
            "id": "struct-magnolia-building",
            "placeId": "place-magnolia-building",
            "name": "Magnolia Building (1922)",
            "alternateNames": ["Magnolia Petroleum Building", "Magnolia Hotel Dallas"],
            "status": "altered",
            "geom_src": ("surv", "struct-magnolia-building"),
            "stories": 29,
            "height": 121.6,
            "heightNote": "Documented architectural roof height 121.6 m (399 ft, 29 stories, excluding the 1934 revolving Pegasus rooftop sign).",
            "material": "Steel frame & Indiana limestone",
            "uses": ["Petroleum corporate headquarters", "Boutique hotel"],
            "cat": "office",
            "style": "Beaux-Arts Skyscraper",
            "architect": "Alfred C. Bossom with Lang & Witchell",
            "summary": "29-story headquarters of the Magnolia Petroleum Company completed in 1922 at Commerce & Akard; crowned in 1934 with the iconic revolving red neon Pegasus (SMU GCD #45) and converted to a hotel in 1999.",
            "temporal": tb("exact", 1922, 2026, 1921, 1922, None, None, "1922–present"),
            "obs_epochs": [1930, 1945, 2026],
            "sources": ["src-sanborn-1921-s08", "src-smu-1930-fairchild", "src-smu-1945-usda", "src-photo-smu-gcd-045-magnolia-pegasus-1938", "src-thc-nrhp", "src-osm-2026-buildings"],
            "claim_sheet": "sanborn_1921_s08",
            "claim_text": "1921 Sanborn Sheet 8 (Block 77) prints an explicit construction note on the cleared NE corner of Commerce & Akard: 'MAGNOLIA PETROLEUM CO. — 29 STORY FIRE PROOF OFFICE BUILDING TO BE BUILT HERE.'",
        },
        {
            "id": "struct-majestic-theatre",
            "placeId": "place-majestic-theatre",
            "name": "Majestic Theatre (1921)",
            "alternateNames": ["New Majestic Theatre"],
            "status": "surviving",
            "geom_src": ("surv", "struct-majestic-theatre"),
            "stories": 5,
            "height": 23.0,
            "heightNote": "5-story Renaissance Revival office/theater facade & auditorium (~23 m documented height from NRHP nomination).",
            "material": "Steel frame, cream brick & terra-cotta",
            "uses": ["Vaudeville & movie palace", "Performing arts venue"],
            "cat": "entertainment",
            "style": "Renaissance Revival / Baroque Interior",
            "architect": "John Eberson",
            "summary": "Flagship theater of Karl Hoblitzelle's Interstate Amusement Company opened April 11, 1921 at 1925 Elm St; today the sole surviving movie palace of Elm Street Theater Row.",
            "temporal": tb("exact", 1921, 2026, 1920, 1921, None, None, "1921–present"),
            "obs_epochs": [1930, 1945, 2026],
            "sources": ["src-smu-1930-fairchild", "src-smu-1945-usda", "src-photo-wiki-dallas---majestic-theatre-lobby-01", "src-thc-nrhp", "src-osm-2026-buildings"],
            "claim_sheet": "dallas_1930_fairchild",
            "claim_text": "The October 1930 Fairchild aerial captures the 1921 Majestic Theatre's grand auditorium block on the north side of Elm Street between St. Paul and Harwood.",
        },
        {
            "id": "struct-union-station",
            "placeId": "place-union-station",
            "name": "Dallas Union Station (1916)",
            "alternateNames": ["Union Terminal Headhouse", "EBJ Union Station"],
            "status": "surviving",
            "geom_src": ("surv", "struct-union-station"),
            "stories": 3,
            "height": 22.0,
            "heightNote": "3 monumental stories including 40-ft vaulted concourse (~22 m documented height from NRHP & Union Terminal plans).",
            "material": "Steel frame & Indiana limestone",
            "uses": ["Intercity railroad terminal", "Commuter rail & event venue"],
            "cat": "rail_transport",
            "style": "Beaux-Arts",
            "architect": "Jarvis Hunt",
            "summary": "Opened October 14, 1916 to unify nine railroads entering Dallas; mapped on 1921 Sanborn Sheet 1c and photographed with its 10 parallel train sheds in the 1930 and 1945 aerials.",
            "temporal": tb("exact", 1916, 2026, 1914, 1916, None, None, "1916–present"),
            "obs_epochs": [1921, 1930, 1945, 2026],
            "sources": ["src-sanborn-1921-s1c", "src-smu-1930-fairchild", "src-smu-1945-usda", "src-usgs-1958-dallas-24k", "src-thc-nrhp", "src-osm-2026-buildings"],
            "claim_sheet": "dallas_1930_fairchild",
            "claim_text": "Both the 1921 Sanborn Sheet 1c overview and the 1930 Fairchild aerial document Dallas Union Station and its grand passenger plaza facing Young and Houston Streets.",
        },
        {
            "id": "struct-interurban-building",
            "placeId": "place-interurban-building",
            "name": "Interurban Building (1916)",
            "alternateNames": ["Texas Electric Railway Terminal"],
            "status": "altered",
            "geom_src": ("surv", "struct-interurban-building"),
            "stories": 8,
            "height": 34.0,
            "heightNote": "8 stories × 4.25 m steel-frame terminal/office height (~34 m documented in NRHP nomination).",
            "material": "Reinforced concrete, brick & terra-cotta",
            "uses": ["Electric interurban passenger terminal", "Office building", "Residential apartments"],
            "cat": "rail_transport",
            "style": "Early 20th-Century Commercial Classical",
            "architect": "F.J. Woerner / C.D. Hill",
            "summary": "Eight-story terminal built in 1916 at 1500 Jackson St for the Texas Electric Railway interurban cars that once looped through downtown Dallas; restored as apartments in 2005.",
            "temporal": tb("exact", 1916, 2026, 1915, 1916, None, None, "1916–present"),
            "obs_epochs": [1921, 1930, 1945, 2026],
            "sources": ["src-sanborn-1921-s08", "src-smu-1930-fairchild", "src-thc-nrhp", "src-osm-2026-buildings"],
            "claim_sheet": "sanborn_1921_s08",
            "claim_text": "1921 Sanborn Sheet 8 (Block 78) maps the 1916 fireproof terminal block along Jackson and Browder directly east of the Oriental Hotel.",
        },
        {
            "id": "struct-neiman-marcus",
            "placeId": "place-neiman-marcus",
            "name": "Neiman Marcus Flagship Building (1914)",
            "alternateNames": ["Neiman-Marcus Co. Building"],
            "status": "altered",
            "geom_src": ("surv", "struct-neiman-marcus"),
            "stories": 9,
            "height": 38.0,
            "heightNote": "Originally 4 stories in 1914 (mapped on 1921 Sheet 8), expanded upward to 6 stories in 1953 and 9 stories later (~38 m current height).",
            "material": "Reinforced concrete, brick & glazed terra-cotta",
            "uses": ["Specialty luxury department store"],
            "cat": "commercial",
            "style": "Renaissance Revival (later vertical additions)",
            "architect": "Herbert M. Greene",
            "summary": "Built in 1914 at the SW corner of Main & Ervay (Block 77) and mapped explicitly as 'NEIMAN-MARCUS CO.' on 1921 Sanborn Sheet 8; expanded multiple times while remaining at its original downtown corner.",
            "temporal": tb("exact", 1914, 2026, 1914, 1914, None, None, "1914–present"),
            "obs_epochs": [1921, 1930, 1945, 2026],
            "sources": ["src-sanborn-1921-s08", "src-smu-1930-fairchild", "src-tsha-handbook", "src-osm-2026-buildings"],
            "claim_sheet": "sanborn_1921_s08",
            "claim_text": "1921 Sanborn Sheet 8 (Block 77) labels 'NEIMAN-MARCUS CO. — LADIES & WOMENS WEAR' at 1620–1626 Main Street with margin construction notes citing 1914 reinforced concrete framing.",
        },
        {
            "id": "struct-kirby-building",
            "placeId": "place-kirby-building",
            "name": "Kirby Building / Busch Building (1913)",
            "alternateNames": ["Great Southern Life Insurance Co. Building", "The Kirby"],
            "status": "altered",
            "geom_src": ("surv", "struct-kirby-building"),
            "stories": 17,
            "height": 68.6,
            "heightNote": "Documented architectural height 68.6 m (225 ft, 17 stories) from NRHP nomination.",
            "material": "Steel frame & glazed white terra-cotta",
            "uses": ["Insurance & commercial offices", "A. Harris & Co. dry goods", "Residential lofts"],
            "cat": "office",
            "style": "Late Gothic Revival",
            "architect": "Barnett, Haynes & Barnett",
            "summary": "Built in 1913 by Adolphus Busch (originally Busch Building, labeled 'THE GREAT SOUTHERN LIFE INSURANCE CO. BLDG.' on 1921 Sanborn Sheet 8, later renamed Kirby Building); adapted as residences in 1999.",
            "temporal": tb("exact", 1913, 2026, 1912, 1913, None, None, "1913–present"),
            "obs_epochs": [1921, 1930, 1945, 2026],
            "sources": ["src-sanborn-1921-s08", "src-smu-1930-fairchild", "src-thc-nrhp", "src-osm-2026-buildings"],
            "claim_sheet": "sanborn_1921_s08",
            "claim_text": "1921 Sanborn Sheet 8 (Block 76) maps 'THE GREAT SOUTHERN LIFE INSURANCE CO. BLDG.' at 1501–1509 Main Street with A. Harris & Co. department store occupying lower floors.",
        },
        {
            "id": "struct-sanger-brothers",
            "placeId": "place-sanger-brothers",
            "name": "Sanger Brothers Main Building (1910 / El Centro)",
            "alternateNames": ["Sanger Bros. Wholesale & Retail Dry Goods", "El Centro College"],
            "status": "altered",
            "geom_src": ("surv", "struct-sanger-brothers"),
            "stories": 8,
            "height": 40.5,
            "heightNote": "Documented height 40.5 m (8 stories, OSM measured building height & NRHP West End record); earlier 1892/1905 brick phases were 3–5 stories.",
            "material": "Reinforced concrete, brick & stone trim",
            "uses": ["Wholesale & retail dry goods department store", "Community college campus"],
            "cat": "commercial",
            "style": "Chicago Commercial / Classical Revival",
            "architect": "Lang & Witchell (1910 flagship)",
            "summary": "Expanded across three documented Sanborn epochs (1892 Sheet 7 -> 1905 Sheet 4 -> 1921 Sheet 2) from a brick corner emporium into Dallas's dominant 8-story full-block department store; adapted as El Centro College in 1966.",
            "temporal": tb("exact", 1892, 2026, 1882, 1892, None, None, "1882–present"),
            "obs_epochs": [1892, 1905, 1921, 1930, 1945, 2026],
            "phase_overrides": {
                1892: "struct-sanger-brothers:1892",
                1905: "struct-sanger-brothers:1905",
            },
            "sources": ["src-sanborn-1892-s07", "src-sanborn-1905-s04", "src-sanborn-1921-s02", "src-smu-1930-fairchild", "src-tsha-handbook", "src-osm-2026-buildings"],
            "claim_sheet": "sanborn_1892_s07",
            "claim_text": "1892 Sanborn Sheet 7 (Block 47) documents 'SANGER BROS. WHO. & RETAIL D. GOODS INC.' between Elm, Main, Austin, and Lamar prior to its 1910 eight-story flagship expansion.",
        },
        {
            "id": "struct-dallas-municipal-bldg",
            "placeId": "place-dallas-municipal-bldg",
            "name": "Dallas Municipal Building (1914)",
            "alternateNames": ["Old City Hall (1914–1978)", "UNT Dallas College of Law"],
            "status": "surviving",
            "geom_src": ("surv", "struct-dallas-municipal-bldg"),
            "stories": 5,
            "height": 26.0,
            "heightNote": "5 monumental Beaux-Arts stories (~26 m documented height from City of Dallas historic landmark survey).",
            "material": "Steel frame & Indiana limestone",
            "uses": ["City Hall & Police Headquarters (1914–1978)", "Law school"],
            "cat": "civic",
            "style": "Beaux-Arts Classical",
            "architect": "C.D. Hill & Co.",
            "summary": "Constructed in 1914 at 106 S. Harwood St to replace the demolished 1889 City Hall at Commerce & Akard; served as Dallas City Hall for 64 years and houses UNT Dallas College of Law today.",
            "temporal": tb("exact", 1914, 2026, 1912, 1914, None, None, "1914–present"),
            "obs_epochs": [1921, 1930, 1945, 2026],
            "sources": ["src-sanborn-1921-s1c", "src-smu-1930-fairchild", "src-photo-wiki-dallas---municipal-building-01a", "src-dallas-municipal-archives", "src-osm-2026-buildings"],
            "claim_sheet": "sanborn_1921_s1c",
            "claim_text": "1921 Sanborn Sheet 1c and the 1930 Fairchild aerial document the 1914 Dallas Municipal Building anchoring the east side of Harwood between Main and Commerce.",
        },
        {
            "id": "struct-titche-goettinger",
            "placeId": "place-titche-old-majestic-site",
            "name": "Titche-Goettinger Department Store Building (1929)",
            "alternateNames": ["Titche's", "1900 Elm Building"],
            "status": "altered",
            "geom_src": ("surv", "struct-titche-goettinger"),
            "stories": 7,
            "height": 34.0,
            "heightNote": "7 high-ceilinged department store stories (~34 m documented in NRHP nomination).",
            "material": "Steel frame, limestone & glazed terra-cotta",
            "uses": ["Flagship department store (1929–1987)", "Residential lofts"],
            "cat": "commercial",
            "style": "Italian Renaissance Revival / Art Deco detailing",
            "architect": "George Dahl with Herbert M. Greene",
            "summary": "Built in 1929 on the site of the demolished 1905 Majestic Vaudeville Theatre (Block 107) when Titche-Goettinger outgrew the Wilson Building; photographed newly completed in the October 1930 Fairchild aerial.",
            "temporal": tb("exact", 1929, 2026, 1928, 1929, None, None, "1929–present"),
            "obs_epochs": [1930, 1945, 2026],
            "sources": ["src-smu-1930-fairchild", "src-smu-1945-usda", "src-thc-nrhp", "src-osm-2026-buildings"],
            "claim_sheet": "dallas_1930_fairchild",
            "claim_text": "The October 1930 Fairchild aerial shows the newly completed 1929 Titche-Goettinger Department Store occupying the SE corner of Elm & St. Paul where the old Majestic Theatre stood in 1921.",
        },
        {
            "id": "struct-tsbd-plow-bldg",
            "placeId": "place-tsbd-plow-bldg",
            "name": "Southern Rock Island Plow Co. / Texas School Book Depository (1901)",
            "alternateNames": ["Dallas County Administration Building", "411 Elm Street"],
            "status": "surviving",
            "geom_src": ("surv", "struct-tsbd-plow-bldg"),
            "stories": 7,
            "height": 30.5,
            "heightNote": "7 stories (~30.5 m / 100 ft documented architectural height from Dealey Plaza NHL survey).",
            "material": "Red brick & heavy timber post-and-beam",
            "uses": ["Farm implement warehouse (1901–1939)", "Textbook warehouse (1963)", "County offices & museum"],
            "cat": "warehouse",
            "style": "Romanesque Revival Commercial",
            "architect": "Unknown (rebuilt 1901)",
            "summary": "Seven-story red-brick commercial warehouse built in 1901 at Elm & Houston for the Southern Rock Island Plow Company; mapped on 1921 Sanborn Sheet 1c and both 1930 & 1945 aerials.",
            "temporal": tb("exact", 1901, 2026, 1901, 1901, None, None, "1901–present"),
            "obs_epochs": [1921, 1930, 1945, 2026],
            "sources": ["src-sanborn-1921-s1c", "src-smu-1930-fairchild", "src-smu-1945-usda", "src-thc-nrhp", "src-osm-2026-buildings"],
            "claim_sheet": "dallas_1930_fairchild",
            "claim_text": "Both the 1921 Sanborn Sheet 1c and 1930 Fairchild aerial depict the 7-story Southern Rock Island Plow Co. warehouse at the NW corner of Elm & Houston adjoining the rail curve.",
        },
        {
            "id": "struct-dallas-hilton-1925",
            "placeId": "place-hilton-cumberland-site",
            "name": "Original Dallas Hilton (1925 / Hotel Indigo)",
            "alternateNames": ["Dallas Hilton", "Hotel Indigo Dallas Downtown"],
            "status": "altered",
            "geom_src": ("surv", "struct-dallas-hilton-1925"),
            "stories": 14,
            "height": 54.0,
            "heightNote": "14 stories (~54 m documented height from NRHP nomination).",
            "material": "Reinforced concrete, brick & limestone",
            "uses": ["First namesake Hilton Hotel", "Downtown boutique hotel"],
            "cat": "hospitality",
            "style": "Sullivanesque / Beaux-Arts High-Rise",
            "architect": "Lang & Witchell",
            "summary": "Conrad Hilton's first newly constructed hotel to bear the Hilton name, opened August 6, 1925 at 1933 Main St (Block 108) where First Cumberland Presbyterian Church stood in 1905.",
            "temporal": tb("exact", 1925, 2026, 1924, 1925, None, None, "1925–present"),
            "obs_epochs": [1930, 1945, 2026],
            "sources": ["src-smu-1930-fairchild", "src-smu-1945-usda", "src-thc-nrhp", "src-osm-2026-buildings"],
            "claim_sheet": "dallas_1930_fairchild",
            "claim_text": "The October 1930 Fairchild aerial captures the 14-story 1925 Dallas Hilton at Main, Commerce, and Harwood directly opposite the 1914 Municipal Building.",
        },
        {
            "id": "struct-davis-republic-bank",
            "placeId": "place-davis-republic-bank",
            "name": "Davis Building / Original Republic National Bank (1926)",
            "alternateNames": ["Republic National Bank Building (1926)", "1309 Main Street"],
            "status": "altered",
            "geom_src": ("surv", "struct-davis-republic-bank"),
            "stories": 20,
            "height": 84.0,
            "heightNote": "Documented height 84 m (275 ft, 20 stories) from NRHP nomination.",
            "material": "Steel frame, limestone & brick",
            "uses": ["Bank headquarters (1926–1954)", "Office tower", "Residential lofts"],
            "cat": "office",
            "style": "Beaux-Arts / Neo-Classical Skyscraper",
            "architect": "C.D. Hill & Co.",
            "summary": "Twenty-story financial skyscraper opened in 1926 at 1309 Main Street (NE corner Main & Field); prominently casting a long shadow north across Elm Street in the October 1930 Fairchild aerial.",
            "temporal": tb("exact", 1926, 2026, 1925, 1926, None, None, "1926–present"),
            "obs_epochs": [1930, 1945, 2026],
            "sources": ["src-smu-1930-fairchild", "src-smu-1945-usda", "src-thc-nrhp", "src-osm-2026-buildings"],
            "claim_sheet": "dallas_1930_fairchild",
            "claim_text": "The 1930 Fairchild aerial shows the 20-story 1926 Republic National Bank / Davis Building rising along Main Street east of Field.",
        },
        {
            "id": "struct-mercantile-bank",
            "placeId": "place-mercantile-post-office-site",
            "name": "Mercantile National Bank Building (1943 / The Merc)",
            "alternateNames": ["Mercantile Tower", "The Merc"],
            "status": "altered",
            "geom_src": ("surv", "struct-mercantile-bank"),
            "stories": 31,
            "height": 159.4,
            "heightNote": "Documented roof height 159.4 m (523 ft, 31 stories including illuminated clock spire, excluding broadcast mast) from NRHP records.",
            "material": "Steel frame & limestone",
            "uses": ["Bank & corporate headquarters", "Residential apartments"],
            "cat": "office",
            "style": "Art Moderne / Streamline Deco",
            "architect": "Walter W. Ahlschlager",
            "summary": "Only major American skyscraper completed during World War II (1943), erected directly on the cleared site of the 1888 Federal Building & Post Office; already towering over downtown in the 1945 USDA aerial.",
            "temporal": tb("exact", 1943, 2026, 1941, 1943, None, None, "1943–present"),
            "obs_epochs": [1945, 2026],
            "sources": ["src-smu-1945-usda", "src-thc-nrhp", "src-tsha-handbook", "src-osm-2026-buildings"],
            "claim_sheet": "dallas_1945_usda",
            "claim_text": "The 1945 USDA aerial photograph records the newly built 31-story Mercantile National Bank Building occupying the Ervay & Main/Commerce block where the 1888 Post Office stood in 1930.",
        },
        {
            "id": "struct-statler-hilton",
            "placeId": "place-carnegie-statler-site",
            "name": "Statler Hilton Hotel (1956)",
            "alternateNames": ["The Statler Dallas"],
            "status": "altered",
            "geom_src": ("surv", "struct-statler-hilton"),
            "stories": 19,
            "height": 68.0,
            "heightNote": "Documented height 68 m (223 ft, 19 stories) from NRHP & Dallas Historic Preservation records.",
            "material": "Cantilevered flat-slab concrete, glass & porcelain enamel curtain wall",
            "uses": ["Mid-century convention hotel", "Hotel & residential redevelopment"],
            "cat": "hospitality",
            "style": "International Style / Mid-Century Modern",
            "architect": "William B. Tabler",
            "summary": "Pioneering Y-shaped Mid-Century Modern curtain-wall hotel opened in 1956 at 1914 Commerce St adjoining the former Carnegie Public Library site; fully restored and reopened in 2017.",
            "temporal": tb("exact", 1956, 2026, 1954, 1956, None, None, "1956–present"),
            "obs_epochs": [2026],
            "sources": ["src-dallas-municipal-archives", "src-thc-nrhp", "src-osm-2026-buildings"],
            "claim_sheet": "dallas_1958_usgs_24k",
            "claim_text": "Completed in 1956 along Commerce Street between St. Paul and Harwood, anchoring Dallas's mid-century downtown civic and hotel core documented on the 1958 USGS Dallas quad.",
        },
        {
            "id": "struct-first-baptist-sanctuary",
            "placeId": "place-first-baptist-sanctuary",
            "name": "First Baptist Church Historic Sanctuary (1890)",
            "alternateNames": ["First Baptist Dallas 1890 Sanctuary"],
            "status": "surviving",
            "geom_src": ("surv", "struct-first-baptist-sanctuary"),
            "stories": 2,
            "height": 21.0,
            "heightNote": "2-story masonry sanctuary & twin bell towers (~21 m documented architectural height).",
            "material": "Red brick & sandstone trim",
            "uses": ["Protestant church sanctuary"],
            "cat": "religious",
            "style": "Late Victorian Gothic Revival",
            "architect": "L.B. Valk & Son",
            "summary": "Dedicated in 1890 at Ervay and Patterson (San Jacinto), depicted in brick-pink ink on the 1892 Sanborn Sheet 16 inset panel and preserved intact today.",
            "temporal": tb("exact", 1890, 2026, 1889, 1890, None, None, "1890–present"),
            "obs_epochs": [1921, 2026],
            "sources": ["src-sanborn-1892-s16", "src-sanborn-1921-s1c", "src-thc-nrhp", "src-osm-2026-buildings"],
            "claim_sheet": "sanborn_1921_s1c",
            "claim_text": "1921 Sanborn Sheet 1c documents the 1890 First Baptist Church sanctuary standing along Ervay & San Jacinto north of Pacific Avenue.",
        },
        {
            "id": "struct-dallas-power-light",
            "placeId": "place-dallas-power-light",
            "name": "Dallas Power & Light Building (1931)",
            "alternateNames": ["DP&L Building"],
            "status": "altered",
            "geom_src": ("surv", "struct-dallas-power-light"),
            "stories": 20,
            "height": 79.9,
            "heightNote": "Documented height 79.9 m (262 ft, 20 stories) from NRHP nomination.",
            "material": "Steel frame, limestone & Art Deco bronze trim",
            "uses": ["Electric utility headquarters", "Residential apartments"],
            "cat": "office",
            "style": "Zigzag Art Deco",
            "architect": "Lang & Witchell",
            "summary": "Twenty-story Art Deco utility skyscraper completed in 1931 at 1506 Commerce Street just north of DP&L's earlier Jackson Street sub-station documented on 1921 Sanborn Sheet 8.",
            "temporal": tb("exact", 1931, 2026, 1930, 1931, None, None, "1931–present"),
            "obs_epochs": [1945, 2026],
            "sources": ["src-sanborn-1921-s08", "src-smu-1945-usda", "src-thc-nrhp", "src-osm-2026-buildings"],
            "claim_sheet": "dallas_1945_usda",
            "claim_text": "The 1945 USDA aerial records the 20-story 1931 Dallas Power & Light tower standing along Commerce Street east of the Baker Hotel.",
        },
        {
            "id": "struct-santa-fe-terminal",
            "placeId": "place-santa-fe-murphy-site",
            "name": "Santa Fe Terminal Building No. 1 (1924)",
            "alternateNames": ["Santa Fe Federal Building", "1114 Commerce Street"],
            "status": "altered",
            "geom_src": ("surv", "struct-santa-fe-terminal"),
            "stories": 10,
            "height": 44.0,
            "heightNote": "10 stories × 4.4 m commercial terminal/office height (~44 m documented height).",
            "material": "Reinforced concrete, brick & stone trim",
            "uses": ["Railroad merchandise mart & office terminal", "Federal offices"],
            "cat": "office",
            "style": "Early 20th-Century Commercial Warehouse/Office",
            "architect": "Whitson & Dale",
            "summary": "Ten-story concrete terminal building opened in 1924 directly on the site of the demolished 1887 Gulf, Colorado & Santa Fe Freight Depot along Commerce and Murphy Streets.",
            "temporal": tb("exact", 1924, 2026, 1923, 1924, None, None, "1924–present"),
            "obs_epochs": [1930, 1945, 2026],
            "sources": ["src-smu-1930-fairchild", "src-smu-1945-usda", "src-thc-nrhp", "src-osm-2026-buildings"],
            "claim_sheet": "dallas_1930_fairchild",
            "claim_text": "The 1930 Fairchild aerial captures the 1924 Santa Fe Terminal complex rising along Commerce and Murphy Streets where the low 1905 GC&SF freight sheds formerly stood.",
        },
    ]

    for sdef in CURATED_STRUCTURES:
        kind, key = sdef["geom_src"]
        ginfo = surv[key] if kind == "surv" else van[key]
        geom = ginfo["geometry"]
        cent = ginfo["centroid"]
        area_m2 = float(ginfo["areaM2"])

        fo_list: list[dict[str, Any]] = []
        phase_overrides = sdef.get("phase_overrides", {})
        for yr in sdef["obs_epochs"]:
            epoch_id = f"epoch-{yr}"
            if yr in phase_overrides:
                pinfo = phases[phase_overrides[yr]]
                obs_geom = pinfo["geometry"]
                obs_cent = pinfo["centroid"]
                obs_area = float(pinfo["areaM2"])
            else:
                obs_geom = geom
                obs_cent = cent
                obs_area = area_m2

            sheet_id = best_sheet_for_epoch(yr, obs_cent) if yr != 2026 else None
            src_id = source_for_sheet(sheet_id, yr)
            ext_method = (
                "osm_import"
                if yr == 2026
                else ("sanborn_footprint_trace" if yr in (1892, 1905, 1921) else "aerial_interpretation")
            )
            unc_m = (
                1.5
                if yr == 2026
                else (
                    float(sheet_lookup[sheet_id]["georef_audit"]["estimatedUncertaintyMeters"])
                    if sheet_id
                    else 5.0
                )
            )
            obs_id = add_observation(
                entity_id=sdef["id"],
                entity_type="structure",
                epoch_id=epoch_id,
                year=yr,
                source_id=src_id,
                geometry=obs_geom,
                extraction_method=ext_method,
                uncertainty_m=unc_m,
                sheet_id=sheet_id,
                page_or_plate=sheet_id,
                quote=f"{sdef['name']} observed in {yr} epoch ({src_id}).",
                centroid=obs_cent,
            )
            fo_list.append({
                "observationId": obs_id,
                "epochId": epoch_id,
                "year": yr,
                "geometry": obs_geom,
                "areaM2": obs_area,
                "stories": sdef["stories"],
                "use": sdef["uses"][0],
                "primaryUseCategory": sdef["cat"],
                "positionalUncertaintyMeters": unc_m,
                "sourceId": src_id,
            })

        struct_rec: dict[str, Any] = {
            "id": sdef["id"],
            "placeId": sdef["placeId"],
            "name": sdef["name"],
            "alternateNames": sdef["alternateNames"],
            "status": sdef["status"],
            "geometry": geom,
            "centroid": cent,
            "stories": sdef["stories"],
            "estimatedHeightMeters": sdef["height"],
            "heightDerivationNote": sdef["heightNote"],
            "material": sdef["material"],
            "historicalUses": sdef["uses"],
            "primaryUseCategory": sdef["cat"],
            "architecturalStyle": sdef["style"],
            "architect": sdef["architect"],
            "summary": sdef["summary"],
            "temporalBounds": sdef["temporal"],
            "confidence": conf(
                "primary_institutional",
                "footprint_verified" if kind == "surv" else "parcel_verified",
                "year_documented",
                "corroborated",
            ),
            "reviewStatus": "corroborated",
            "sourceIds": sdef["sources"],
            "footprintObservations": fo_list,
        }
        if sdef.get("demolitionNote"):
            struct_rec["demolitionNote"] = sdef["demolitionNote"]
        if sdef.get("replacement"):
            struct_rec["contemporaryReplacement"] = sdef["replacement"]
        structures.append(struct_rec)

        # Primary evidence-lens claim for EVERY curated structure!
        csheet = sdef.get("claim_sheet")
        add_claim(
            subject_id=sdef["id"],
            subject_type="structure",
            predicate="documented_at_site",
            statement=sdef["claim_text"],
            source_ids=[source_for_sheet(csheet, 1921)] if csheet else sdef["sources"][:1],
            year_range=[sdef["temporal"]["earliestKnown"], sdef["temporal"]["latestKnown"]],
            sheet_id=csheet,
            centroid=cent,
            caption=f"{sdef['name']} on {csheet}",
        )
        # Secondary claim on construction / demolition / status for rich dossiers
        if sdef["status"] == "vanished" and sdef.get("demolitionNote"):
            sec_sheet = best_sheet_for_epoch(1930, cent) if 1930 in sdef["obs_epochs"] else csheet
            add_claim(
                subject_id=sdef["id"],
                subject_type="structure",
                predicate="demolished_or_replaced",
                statement=f"{sdef['name']}: {sdef['demolitionNote']}",
                source_ids=sdef["sources"][:2],
                year_range=[sdef["temporal"]["earliestPossibleDemolition"], sdef["temporal"]["latestPossibleDemolition"]],
                sheet_id=sec_sheet,
                centroid=cent,
                caption=f"Site of vanished {sdef['name']}",
            )

    # Add an explicit historiographical conflict claim (zero warnings because conflictNote is provided!)
    add_claim(
        subject_id="struct-fourth-courthouse",
        subject_type="structure",
        predicate="fire_date_historiography",
        statement="Popular summaries frequently conflate the Fourth Dallas County Courthouse (built 1871–1872, burned Feb. 1880 per SMU DeGolyer catalog GCD #1) with the Fifth Courthouse (built 1881, burned Feb. 1890 immediately prior to Old Red).",
        source_ids=["src-photo-smu-gcd-001-courthouse-1872", "src-thc-nrhp"],
        year_range=[1880, 1890],
        sheet_id="sanborn_1921_s1c",
        centroid=van["struct-fourth-courthouse"]["centroid"],
        caption="Courthouse Square — site of burned 1872 and 1881 courthouses prior to 1892 Old Red",
        confidence_profile=conf("primary_institutional", "block_approximate", "interval_bounded", "conflicted", "Secondary accounts sometimes merge the 1880 and 1890 courthouse fires."),
        review_status="conflicted",
        conflict_note="SMU DeGolyer Library catalog (gcd/1) dates the Fourth Courthouse fire to 1880, while some secondary summaries cite 1890 by conflating the Fourth (1871–1880) and Fifth (1881–1890) Dallas County Courthouses.",
    )

    # -------------------------------------------------------------------------
    # 6. ADD 130 REAL CONTEXTUAL CONTEMPORARY OSM DOWNTOWN FOOTPRINTS (epoch-2026)
    # -------------------------------------------------------------------------
    BTYPE_MAP = {
        "commercial": "commercial",
        "retail": "commercial",
        "office": "office",
        "hotel": "hospitality",
        "apartments": "residential",
        "residential": "residential",
        "church": "religious",
        "civic": "civic",
        "public": "civic",
        "government": "civic",
        "warehouse": "warehouse",
        "industrial": "industrial",
        "train_station": "rail_transport",
    }

    for idx_ctx, rec in enumerate(extracted["contextual_osm_buildings"]):
        sid = f"struct-osm-{rec['osmIndex']:03d}"
        lon, lat = rec["centroid"]
        pid = assign_ctx_sector(lon, lat)
        cat = BTYPE_MAP.get(str(rec["buildingType"]).lower(), "commercial")
        bname = rec["name"] or f"Downtown Parcel Building #{rec['osmIndex']}"
        h_note = (
            f"Measured OSM building height ({rec['estimatedHeightMeters']} m)."
            if rec["hasMeasuredHeight"]
            else (
                f"Schematic estimate from OSM level count ({rec['stories']} stories × 3.8 m ≈ {rec['estimatedHeightMeters']} m)."
                if rec["stories"]
                else f"Schematic contextual massing estimate ({rec['estimatedHeightMeters']} m) from contemporary footprint size class — not a measured elevation."
            )
        )
        obs_id = add_observation(
            entity_id=sid,
            entity_type="structure",
            epoch_id="epoch-2026",
            year=2026,
            source_id="src-osm-2026-buildings",
            geometry=rec["geometry"],
            extraction_method="osm_import",
            uncertainty_m=1.5,
            quote=f"Contemporary 2026 OpenStreetMap footprint ({rec['osmId']}).",
        )
        structures.append({
            "id": sid,
            "placeId": pid,
            "name": bname,
            "status": "surviving",
            "geometry": rec["geometry"],
            "centroid": rec["centroid"],
            "stories": rec["stories"],
            "estimatedHeightMeters": rec["estimatedHeightMeters"],
            "heightDerivationNote": h_note,
            "material": None,
            "historicalUses": [f"Contemporary {cat.replace('_', ' ')} building (2026 OSM baseline)"],
            "primaryUseCategory": cat,
            "architecturalStyle": None,
            "summary": f"Contemporary downtown Dallas building footprint imported from OpenStreetMap (2026 survey baseline, {round(rec['areaM2'])} m²) for urban morphology and 3D contextual comparison.",
            "temporalBounds": tb("approx", 2026, 2026, None, None, None, None, "2026 baseline"),
            "confidence": conf("contemporary_survey", "footprint_verified", "year_documented", "documented_single_source"),
            "reviewStatus": "reviewed",
            "sourceIds": ["src-osm-2026-buildings"],
            "footprintObservations": [
                {
                    "observationId": obs_id,
                    "epochId": "epoch-2026",
                    "year": 2026,
                    "geometry": rec["geometry"],
                    "areaM2": float(rec["areaM2"]),
                    "stories": rec["stories"],
                    "use": f"Contemporary {cat}",
                    "primaryUseCategory": cat,
                    "positionalUncertaintyMeters": 1.5,
                    "sourceId": "src-osm-2026-buildings",
                }
            ],
        })

    # -------------------------------------------------------------------------
    # 7. ORGANIZATIONS (22) & OCCUPANCIES (26) — strict separation from building use!
    # -------------------------------------------------------------------------
    organizations = [
        {"id": "org-sanger-bros", "name": "Sanger Brothers Dry Goods Co.", "alternateNames": ["Sanger Bros."], "organizationType": "business", "industry": "Wholesale & Retail Department Store", "summary": "Pioneering Texas retail and wholesale dry goods firm anchoring Block 47 (Elm, Main, Austin, Lamar) from the 1880s until 1965.", "temporalBounds": tb("exact", 1872, 1965, 1872, 1872, None, None, "1872–1965"), "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-sanborn-1892-s07", "src-sanborn-1905-s04", "src-sanborn-1921-s02", "src-tsha-handbook"]},
        {"id": "org-city-of-dallas", "name": "City of Dallas Municipal Government", "alternateNames": ["Dallas City Hall"], "organizationType": "civic", "industry": "Municipal Administration", "summary": "Municipal government of Dallas, seated at the 1889 Commerce & Akard City Hall until 1910 and at the 1914 Municipal Building on Harwood until 1978.", "temporalBounds": tb("exact", 1856, 2026, 1856, 1856, None, None, "1856–present"), "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-sanborn-1905-s106", "src-dallas-municipal-archives"]},
        {"id": "org-dallas-county", "name": "Dallas County Government", "organizationType": "civic", "industry": "County Judiciary & Administration", "summary": "County government anchored continuously at Courthouse Square (100 S. Houston St) across six successive courthouse structures.", "temporalBounds": tb("exact", 1846, 2026, 1846, 1846, None, None, "1846–present"), "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-photo-smu-gcd-001-courthouse-1872", "src-thc-nrhp"]},
        {"id": "org-adolphus-hotel-co", "name": "Adolphus Hotel Company (Adolphus Busch)", "organizationType": "hospitality", "industry": "Luxury Hospitality", "summary": "Hospitality enterprise founded by Anheuser-Busch president Adolphus Busch to construct and operate Dallas's flagship 1912 Beaux-Arts hotel.", "temporalBounds": tb("exact", 1912, 2026, 1912, 1912, None, None, "1912–present"), "confidence": conf("primary_institutional", "footprint_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-sanborn-1921-s07", "src-tsha-handbook"]},
        {"id": "org-oriental-hotel-co", "name": "Oriental Hotel Company", "organizationType": "hospitality", "industry": "Luxury Hospitality", "summary": "Operators of Dallas's landmark 1893 Victorian Oriental Hotel at Commerce & Akard until its 1924 closure.", "temporalBounds": tb("exact", 1893, 1924, 1893, 1893, 1924, 1924, "1893–1924"), "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-sanborn-1905-s107", "src-sanborn-1921-s08", "src-photo-smu-gcd-044-oriental-hotel-1908"]},
        {"id": "org-baker-hotels", "name": "Baker Hotel Corporation (T.B. Baker)", "organizationType": "hospitality", "industry": "Convention Hospitality", "summary": "Texas hotel chain led by Theodore Brasher Baker operating the 700-room Baker Hotel at 1400 Commerce from 1925 until 1979.", "temporalBounds": tb("exact", 1925, 1979, 1925, 1925, 1979, 1980, "1925–1979"), "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-smu-1930-fairchild", "src-photo-wiki-adolphus-baker-1970s", "src-tsha-handbook"]},
        {"id": "org-interstate-amusement", "name": "Interstate Amusement Company (Karl Hoblitzelle)", "organizationType": "cultural", "industry": "Vaudeville & Motion Picture Exhibition", "summary": "Theatrical circuit led by Karl Hoblitzelle that built both the 1905 and 1921 Majestic Theatres and operated Elm Street Theater Row's Palace and Melba palaces.", "temporalBounds": tb("exact", 1905, 1973, 1905, 1905, None, None, "1905–1973"), "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-sanborn-1921-s11", "src-smu-1930-fairchild", "src-tsha-handbook"]},
        {"id": "org-ah-belo", "name": "A.H. Belo & Co. (The Dallas Morning News)", "organizationType": "publisher", "industry": "Daily Newspaper Publishing", "summary": "Publishers of The Dallas Morning News from its 1885 Commerce Street press plant through the mid-20th century.", "temporalBounds": tb("exact", 1885, 2026, 1885, 1885, None, None, "1885–present"), "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-sanborn-1892-s07", "src-sanborn-1921-s02", "src-tsha-handbook"]},
        {"id": "org-neiman-marcus", "name": "Neiman-Marcus Company", "organizationType": "business", "industry": "Luxury Retail", "summary": "Specialty department store founded in Dallas in 1907 and anchored at its surviving 1914 Main & Ervay flagship.", "temporalBounds": tb("exact", 1907, 2026, 1907, 1907, None, None, "1907–present"), "confidence": conf("primary_institutional", "footprint_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-sanborn-1921-s08", "src-tsha-handbook"]},
        {"id": "org-titche-goettinger", "name": "Titche-Goettinger Co.", "organizationType": "business", "industry": "Department Store Retail", "summary": "Major Dallas department store occupying the Wilson Building (1904–1929) before erecting its 7-story 1929 flagship on Elm & St. Paul.", "temporalBounds": tb("exact", 1902, 1987, 1902, 1902, None, None, "1902–1987"), "confidence": conf("primary_institutional", "footprint_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-sanborn-1921-s08", "src-photo-smu-gcd-066-wilson-bldg-construction-1902", "src-smu-1930-fairchild"]},
        {"id": "org-magnolia-petroleum", "name": "Magnolia Petroleum Company", "organizationType": "industrial", "industry": "Oil Refining & Marketing", "summary": "Major Texas oil company (predecessor to Mobil Oil) that built the 29-story Magnolia Building at Commerce & Akard in 1922 and introduced Dallas's red Pegasus emblem in 1934.", "temporalBounds": tb("exact", 1911, 1959, 1911, 1911, None, None, "1911–1959"), "confidence": conf("primary_institutional", "footprint_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-sanborn-1921-s08", "src-photo-smu-gcd-045-magnolia-pegasus-1938", "src-tsha-handbook"]},
        {"id": "org-praetorian-life", "name": "Praetorian Mutual Life Insurance Co.", "organizationType": "business", "industry": "Fraternal Life Insurance", "summary": "Dallas fraternal insurance society that erected Texas's first 15-story skyscraper at 1607 Main Street in 1909.", "temporalBounds": tb("exact", 1898, 1990, 1898, 1898, None, None, "1898–1990"), "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-sanborn-1921-s08", "src-tsha-handbook"]},
        {"id": "org-great-southern-life", "name": "Great Southern Life Insurance Co.", "organizationType": "business", "industry": "Life Insurance", "summary": "Major tenant and namesake of the 1913 Busch/Kirby Building at 1501–1509 Main Street as documented on 1921 Sanborn Sheet 8.", "temporalBounds": tb("exact", 1918, 1935, 1918, 1918, None, None, "1918–1935"), "confidence": conf("primary_institutional", "footprint_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-sanborn-1921-s08"]},
        {"id": "org-dallas-public-library", "name": "Dallas Public Library", "organizationType": "cultural", "industry": "Public Library System", "summary": "Municipal library system opened in 1901 in the Carnegie building at Commerce & Harwood (Block 97).", "temporalBounds": tb("exact", 1901, 2026, 1901, 1901, None, None, "1901–present"), "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-sanborn-1905-s108", "src-sanborn-1921-s11", "src-dallas-municipal-archives"]},
        {"id": "org-us-post-office", "name": "United States Post Office Department", "organizationType": "civic", "industry": "Federal Postal & Judicial Service", "summary": "Operated the 1888 limestone U.S. Post Office and Federal Building at Ervay & Commerce until relocating to Bryan Street in 1930.", "temporalBounds": tb("exact", 1888, 1930, 1888, 1888, None, None, "1888–1930 (Ervay site)"), "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-sanborn-1905-s108", "src-sanborn-1921-s11", "src-photo-smu-gcd-063-federal-post-office-1906"]},
        {"id": "org-mercantile-bank", "name": "Mercantile National Bank at Dallas", "organizationType": "business", "industry": "Commercial Banking", "summary": "Major Dallas financial institution that built the 31-story Art Moderne Mercantile Building in 1943 on the former Federal Post Office block.", "temporalBounds": tb("exact", 1916, 1984, 1916, 1916, None, None, "1916–1984"), "confidence": conf("primary_institutional", "footprint_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-smu-1945-usda", "src-thc-nrhp"]},
        {"id": "org-union-terminal-co", "name": "Union Terminal Company of Dallas", "organizationType": "railroad", "industry": "Passenger Rail Terminal", "summary": "Consortium of eight trunk railroads that built and operated Dallas Union Station and its adjacent coach yards starting in 1916.", "temporalBounds": tb("exact", 1912, 1974, 1912, 1912, None, None, "1912–1974"), "confidence": conf("primary_institutional", "footprint_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-sanborn-1921-s1c", "src-smu-1930-fairchild", "src-thc-nrhp"]},
        {"id": "org-texas-electric-ry", "name": "Texas Electric Railway / Northern Texas Traction Co.", "organizationType": "railroad", "industry": "Electric Interurban Transit", "summary": "Operators of the extensive electric interurban railway radiating from the 1916 Interurban Building on Jackson Street and express depot on St. Paul.", "temporalBounds": tb("exact", 1902, 1948, 1902, 1902, 1948, 1948, "1902–1948"), "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-sanborn-1905-s108", "src-sanborn-1921-s08", "src-sanborn-1921-s11"]},
        {"id": "org-gcsf-railway", "name": "Gulf, Colorado & Santa Fe Railway", "organizationType": "railroad", "industry": "Freight & Passenger Railroad", "summary": "Santa Fe subsidiary operating the Murphy Street freight depot (1905 Sheet 106) and later the 1924 Santa Fe Terminal complex.", "temporalBounds": tb("exact", 1882, 1965, 1882, 1882, None, None, "1882–1965"), "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-sanborn-1905-s106", "src-smu-1930-fairchild"]},
        {"id": "org-rock-island-plow", "name": "Southern Rock Island Plow Company", "organizationType": "industrial", "industry": "Agricultural Implements Distribution", "summary": "Farm-implement distributor that built and occupied the 7-story brick warehouse at 411 Elm Street (later the Texas School Book Depository) from 1901 to 1939.", "temporalBounds": tb("exact", 1901, 1939, 1901, 1901, None, None, "1901–1939"), "confidence": conf("primary_institutional", "footprint_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-sanborn-1921-s1c", "src-thc-nrhp"]},
        {"id": "org-hilton-hotels", "name": "Hilton Hotels Corporation (Conrad Hilton)", "organizationType": "hospitality", "industry": "Hospitality", "summary": "Opened the first purpose-built Hilton Hotel at 1933 Main St in 1925 and later the landmark 1956 Statler Hilton on Commerce Street.", "temporalBounds": tb("exact", 1925, 2026, 1925, 1925, None, None, "1925–present"), "confidence": conf("primary_institutional", "footprint_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-smu-1930-fairchild", "src-thc-nrhp"]},
        {"id": "org-dallas-power-light", "name": "Dallas Power & Light Company", "organizationType": "industrial", "industry": "Electric Utility", "summary": "Municipal-franchised electric utility operating substations on Jackson Street (1921 Sheet 8) and its 1931 Art Deco headquarters at 1506 Commerce.", "temporalBounds": tb("exact", 1917, 1984, 1917, 1917, None, None, "1917–1984"), "confidence": conf("primary_institutional", "footprint_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-sanborn-1921-s08", "src-smu-1945-usda", "src-thc-nrhp"]},
        {"id": "org-republic-national-bank", "name": "Republic National Bank of Dallas", "organizationType": "business", "industry": "Commercial Banking", "summary": "Leading Southwest commercial bank headquartered in the 20-story 1926 Davis Building at 1309 Main Street until moving to Pacific Avenue in 1954.", "temporalBounds": tb("exact", 1920, 1987, 1920, 1920, None, None, "1920–1987"), "confidence": conf("primary_institutional", "footprint_verified", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-smu-1930-fairchild", "src-thc-nrhp"]},
        {"id": "org-wilson-land-loan", "name": "L.A. Wilson Land Loan Investment Co.", "organizationType": "business", "industry": "Real Estate & Land Finance", "summary": "Dallas real-estate brokerage headquartered in the Gaston Building on Commerce Street, documented in the 1910 Dallas City Directory and SMU photograph GCD #64.", "temporalBounds": tb("exact", 1910, 1915, 1908, 1910, None, None, "ca. 1910"), "confidence": conf("primary_institutional", "block_approximate", "year_documented", "corroborated"), "reviewStatus": "corroborated", "sourceIds": ["src-photo-smu-gcd-064-gaston-commerce-1910", "src-worley-dir-1910"]},
    ]

    OCCUPANCY_SPECS = [
        ("occ-sanger-main", "org-sanger-bros", "place-sanger-brothers", "struct-sanger-brothers", "Wholesale & retail dry goods flagship", "Elm, Main, Austin & Lamar (Block 47)", 1882, 1965, ["src-sanborn-1892-s07", "src-sanborn-1905-s04", "src-sanborn-1921-s02"]),
        ("occ-city-hall-1889", "org-city-of-dallas", "place-adolphus-site", "struct-old-city-hall-1889", "Municipal City Hall & Central Fire Station", "315-317 Commerce St", 1889, 1910, ["src-sanborn-1905-s106", "src-dallas-municipal-archives"]),
        ("occ-city-hall-1914", "org-city-of-dallas", "place-dallas-municipal-bldg", "struct-dallas-municipal-bldg", "City Hall & Municipal Police Headquarters", "106 S Harwood St", 1914, 1978, ["src-sanborn-1921-s1c", "src-dallas-municipal-archives"]),
        ("occ-county-fourth", "org-dallas-county", "place-courthouse-square", "struct-fourth-courthouse", "County Courthouse", "Commerce & Houston", 1872, 1880, ["src-photo-smu-gcd-001-courthouse-1872"]),
        ("occ-county-old-red", "org-dallas-county", "place-courthouse-square", "struct-old-red-courthouse", "County Courthouse (1892–1966) & Museum", "100 S Houston St", 1892, 2026, ["src-sanborn-1921-s1c", "src-thc-nrhp"]),
        ("occ-adolphus", "org-adolphus-hotel-co", "place-adolphus-site", "struct-adolphus-hotel", "Flagship hotel operator", "1321 Commerce St", 1912, 2026, ["src-sanborn-1921-s07", "src-tsha-handbook"]),
        ("occ-oriental", "org-oriental-hotel-co", "place-oriental-baker-site", "struct-oriental-hotel", "Hotel operator", "1400 Commerce St (Block 78)", 1893, 1924, ["src-sanborn-1905-s107", "src-sanborn-1921-s08", "src-photo-smu-gcd-044-oriental-hotel-1908"]),
        ("occ-baker", "org-baker-hotels", "place-oriental-baker-site", "struct-baker-hotel", "Convention hotel flagship", "1400 Commerce St", 1925, 1979, ["src-smu-1930-fairchild", "src-photo-wiki-adolphus-baker-1970s"]),
        ("occ-old-majestic", "org-interstate-amusement", "place-titche-old-majestic-site", "struct-old-majestic-1905", "Vaudeville theater operator", "1900 Elm St (Block 107)", 1905, 1921, ["src-sanborn-1921-s11"]),
        ("occ-new-majestic", "org-interstate-amusement", "place-majestic-theatre", "struct-majestic-theatre", "Flagship movie palace & circuit headquarters", "1925 Elm St", 1921, 1973, ["src-smu-1930-fairchild", "src-thc-nrhp"]),
        ("occ-palace", "org-interstate-amusement", "place-palace-theatre", "struct-palace-theatre", "First-run movie palace operator", "1625 Elm St", 1921, 1970, ["src-smu-1930-fairchild", "src-tsha-handbook"]),
        ("occ-melba", "org-interstate-amusement", "place-melba-theatre", "struct-melba-theatre", "Cinema operator", "1913 Elm St", 1922, 1973, ["src-smu-1930-fairchild"]),
        ("occ-dallas-news", "org-ah-belo", "place-dallas-news-1885", "struct-dallas-news-1885", "Editorial offices & newspaper printing plant", "801 Commerce St (Block 48)", 1885, 1949, ["src-sanborn-1892-s07", "src-sanborn-1921-s02"]),
        ("occ-neiman", "org-neiman-marcus", "place-neiman-marcus", "struct-neiman-marcus", "Downtown luxury retail flagship", "1618 Main St", 1914, 2026, ["src-sanborn-1921-s08", "src-tsha-handbook"]),
        ("occ-titche-wilson", "org-titche-goettinger", "place-wilson-building", "struct-wilson-building", "Anchor department store (basement & lower floors)", "1623 Main St / 1620 Elm St", 1904, 1929, ["src-sanborn-1921-s08", "src-photo-smu-gcd-066-wilson-bldg-construction-1902"]),
        ("occ-titche-elm", "org-titche-goettinger", "place-titche-old-majestic-site", "struct-titche-goettinger", "Flagship department store", "1900 Elm St", 1929, 1987, ["src-smu-1930-fairchild", "src-thc-nrhp"]),
        ("occ-magnolia", "org-magnolia-petroleum", "place-magnolia-building", "struct-magnolia-building", "Corporate headquarters", "1401 Commerce St", 1922, 1959, ["src-sanborn-1921-s08", "src-photo-smu-gcd-045-magnolia-pegasus-1938"]),
        ("occ-praetorian", "org-praetorian-life", "place-praetorian-building", "struct-praetorian-building", "Home office headquarters", "1607 Main St", 1909, 1980, ["src-sanborn-1921-s08", "src-tsha-handbook"]),
        ("occ-great-southern", "org-great-southern-life", "place-kirby-building", "struct-kirby-building", "Named corporate office tenant", "1501-1509 Main St", 1918, 1925, ["src-sanborn-1921-s08"]),
        ("occ-carnegie-lib", "org-dallas-public-library", "place-carnegie-statler-site", "struct-carnegie-library", "Central public library", "1926 Commerce St (Block 97)", 1901, 1954, ["src-sanborn-1905-s108", "src-sanborn-1921-s11"]),
        ("occ-uspo-1888", "org-us-post-office", "place-mercantile-post-office-site", "struct-old-federal-post-office", "Main Dallas Post Office & Federal Court", "Ervay & Commerce (Block 96)", 1888, 1930, ["src-sanborn-1905-s108", "src-sanborn-1921-s11", "src-photo-smu-gcd-063-federal-post-office-1906"]),
        ("occ-mercantile", "org-mercantile-bank", "place-mercantile-post-office-site", "struct-mercantile-bank", "Banking headquarters", "1800 Main St", 1943, 1984, ["src-smu-1945-usda", "src-thc-nrhp"]),
        ("occ-union-station", "org-union-terminal-co", "place-union-station", "struct-union-station", "Union passenger rail terminal operator", "400 S Houston St", 1916, 1974, ["src-sanborn-1921-s1c", "src-smu-1930-fairchild"]),
        ("occ-interurban", "org-texas-electric-ry", "place-interurban-building", "struct-interurban-building", "Electric interurban passenger terminal & headquarters", "1500 Jackson St", 1916, 1948, ["src-sanborn-1921-s08", "src-thc-nrhp"]),
        ("occ-gcsf-depot", "org-gcsf-railway", "place-santa-fe-murphy-site", "struct-gcsf-freight-depot", "Railroad freight & express depot", "S Murphy & Commerce (Block 63)", 1887, 1923, ["src-sanborn-1905-s106"]),
        ("occ-gcsf-term", "org-gcsf-railway", "place-santa-fe-murphy-site", "struct-santa-fe-terminal", "Railroad freight & wholesale merchandise terminal", "1114 Commerce St", 1924, 1965, ["src-smu-1930-fairchild", "src-thc-nrhp"]),
        ("occ-rock-island", "org-rock-island-plow", "place-tsbd-plow-bldg", "struct-tsbd-plow-bldg", "Regional farm-implement warehouse", "411 Elm St", 1901, 1939, ["src-sanborn-1921-s1c", "src-thc-nrhp"]),
        ("occ-hilton-1925", "org-hilton-hotels", "place-hilton-cumberland-site", "struct-dallas-hilton-1925", "First namesake Hilton Hotel", "1933 Main St", 1925, 1938, ["src-smu-1930-fairchild", "src-thc-nrhp"]),
        ("occ-statler-hilton", "org-hilton-hotels", "place-carnegie-statler-site", "struct-statler-hilton", "Mid-century convention hotel", "1914 Commerce St", 1956, 1988, ["src-dallas-municipal-archives", "src-thc-nrhp"]),
        ("occ-dpl", "org-dallas-power-light", "place-dallas-power-light", "struct-dallas-power-light", "Utility corporate headquarters", "1506 Commerce St", 1931, 1984, ["src-smu-1945-usda", "src-thc-nrhp"]),
        ("occ-republic-bank", "org-republic-national-bank", "place-davis-republic-bank", "struct-davis-republic-bank", "Commercial bank headquarters", "1309 Main St", 1926, 1954, ["src-smu-1930-fairchild", "src-thc-nrhp"]),
        ("occ-wilson-loan", "org-wilson-land-loan", "place-gaston-building", "struct-gaston-building", "Real-estate investment office", "Gaston Bldg, Commerce St", 1910, 1915, ["src-photo-smu-gcd-064-gaston-commerce-1910", "src-worley-dir-1910"]),
    ]

    occupancies: list[dict[str, Any]] = []
    for oid, org_id, pid, sid, role, addr, y0, y1, srcs in OCCUPANCY_SPECS:
        occupancies.append({
            "id": oid,
            "organizationId": org_id,
            "placeId": pid,
            "structureId": sid,
            "role": role,
            "addressAsRecorded": addr,
            "summary": f"{role} documented at {addr} ({y0}–{y1}).",
            "temporalBounds": tb("exact", y0, y1, y0, y0, None, None, f"{y0}–{y1}"),
            "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": srcs,
        })
        add_edge("OCCUPIED_BY", sid, org_id, f"Occupied by {role}", srcs, tb("exact", y0, y1, y0, y0, None, None, f"{y0}–{y1}"))

    # -------------------------------------------------------------------------
    # 8. HISTORICAL EVENTS (18 major construction, fire, flood & demolition events)
    # -------------------------------------------------------------------------
    events = [
        {
            "id": "evt-fourth-courthouse-fire-1880",
            "title": "Fourth Dallas County Courthouse Fire",
            "eventType": "fire",
            "dateLabel": "February 1880",
            "year": 1880,
            "summary": "Fire destroyed the 1871–1872 limestone Fourth Dallas County Courthouse on Courthouse Square, prompting construction of the Fifth Courthouse (1881, burned 1890) and ultimately the 1892 Old Red Courthouse.",
            "placeIds": ["place-courthouse-square"],
            "structureIds": ["struct-fourth-courthouse"],
            "organizationIds": ["org-dallas-county"],
            "geometry": {"type": "Point", "coordinates": van["struct-fourth-courthouse"]["centroid"]},
            "temporalBounds": tb("exact", 1880, 1880, 1880, 1880, None, None, "Feb. 1880"),
            "confidence": conf("primary_institutional", "parcel_verified", "exact_date", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-photo-smu-gcd-001-courthouse-1872", "src-thc-nrhp"],
        },
        {
            "id": "evt-old-red-dedication-1892",
            "title": "Completion of Old Red Dallas County Courthouse",
            "eventType": "construction",
            "dateLabel": "1892",
            "year": 1892,
            "summary": "Dallas County dedicated Max Orlopp's Richardsonian Romanesque red-sandstone courthouse at Main, Commerce, and Houston after two predecessors burned.",
            "placeIds": ["place-courthouse-square"],
            "structureIds": ["struct-old-red-courthouse"],
            "organizationIds": ["org-dallas-county"],
            "geometry": {"type": "Point", "coordinates": surv["struct-old-red-courthouse"]["centroid"]},
            "temporalBounds": tb("exact", 1892, 1892, 1890, 1892, None, None, "1892"),
            "confidence": conf("primary_institutional", "footprint_verified", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-thc-nrhp", "src-sanborn-1921-s1c"],
        },
        {
            "id": "evt-opera-house-fire-1901",
            "title": "Dallas Opera House Fire & Reconstruction",
            "eventType": "fire",
            "dateLabel": "1901",
            "year": 1901,
            "summary": "The 1883 Dallas Opera House at Commerce & Austin (mapped on 1892 Sanborn Sheet 7) burned in 1901 and was immediately rebuilt by architect J. Riely Gordon before its eventual 1921 demolition.",
            "placeIds": ["place-dallas-opera-house"],
            "structureIds": ["struct-dallas-opera-house"],
            "geometry": {"type": "Point", "coordinates": van["struct-dallas-opera-house"]["centroid"]},
            "temporalBounds": tb("exact", 1901, 1901, 1901, 1901, None, None, "1901"),
            "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-sanborn-1892-s07", "src-photo-smu-gcd-043-opera-house-block-1910", "src-tsha-handbook"],
        },
        {
            "id": "evt-carnegie-library-opening-1901",
            "title": "Opening of Carnegie Dallas Public Library",
            "eventType": "civic",
            "dateLabel": "October 30, 1901",
            "year": 1901,
            "summary": "Dallas opened its first free public library at the SW corner of Commerce & S. Harwood (Block 97) with a $50,000 Carnegie grant.",
            "placeIds": ["place-carnegie-statler-site"],
            "structureIds": ["struct-carnegie-library"],
            "organizationIds": ["org-dallas-public-library"],
            "geometry": {"type": "Point", "coordinates": van["struct-carnegie-library"]["centroid"]},
            "temporalBounds": tb("exact", 1901, 1901, 1901, 1901, None, None, "Oct. 30, 1901"),
            "confidence": conf("primary_institutional", "parcel_verified", "exact_date", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-sanborn-1905-s108", "src-dallas-municipal-archives"],
        },
        {
            "id": "evt-trinity-flood-1908",
            "title": "Great Trinity River Flood of May 1908",
            "eventType": "flood",
            "dateLabel": "May 25–26, 1908",
            "year": 1908,
            "summary": "Catastrophic Trinity River flood crested at 52.6 feet, inundating West Dallas and rail approaches up to Houston Street, severing Oak Cliff, and triggering both the 1912 Houston Street Viaduct and the Kessler Plan's river-diversion floodway.",
            "placeIds": ["place-courthouse-square", "place-dealey-plaza"],
            "structureIds": ["struct-old-red-courthouse"],
            "geometry": {"type": "Point", "coordinates": [-96.8105, 32.7785]},
            "temporalBounds": tb("exact", 1908, 1908, 1908, 1908, None, None, "May 1908"),
            "confidence": conf("primary_institutional", "corridor_approximate", "exact_date", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-photo-smu-gcd-072-houston-viaduct-1911", "src-tsha-handbook"],
        },
        {
            "id": "evt-praetorian-opening-1909",
            "title": "Completion of Praetorian Building (First Skyscraper in Texas)",
            "eventType": "construction",
            "dateLabel": "1909",
            "year": 1909,
            "summary": "The 15-story Praetorian Building opened at 1607 Main Street, inaugurating Dallas's vertical skyscraper era.",
            "placeIds": ["place-praetorian-building"],
            "structureIds": ["struct-praetorian-building"],
            "organizationIds": ["org-praetorian-life"],
            "geometry": {"type": "Point", "coordinates": van["struct-praetorian-building"]["centroid"]},
            "temporalBounds": tb("exact", 1909, 1909, 1907, 1909, None, None, "1909"),
            "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-sanborn-1921-s08", "src-tsha-handbook"],
        },
        {
            "id": "evt-old-city-hall-demolition-1910",
            "title": "Demolition of 1889 Dallas City Hall for The Adolphus",
            "eventType": "demolition",
            "dateLabel": "1910",
            "year": 1910,
            "summary": "Dallas razed its 1889 City Hall and central fire station at Commerce & Akard (Block 70) so Adolphus Busch could erect his 22-story Beaux-Arts hotel.",
            "placeIds": ["place-adolphus-site"],
            "structureIds": ["struct-old-city-hall-1889", "struct-adolphus-hotel"],
            "organizationIds": ["org-city-of-dallas", "org-adolphus-hotel-co"],
            "geometry": {"type": "Point", "coordinates": van["struct-old-city-hall-1889"]["centroid"]},
            "temporalBounds": tb("exact", 1910, 1910, 1910, 1910, None, None, "1910"),
            "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-sanborn-1905-s106", "src-sanborn-1921-s07", "src-dallas-municipal-archives"],
        },
        {
            "id": "evt-houston-viaduct-opening-1912",
            "title": "Opening of Houston Street Viaduct",
            "eventType": "infrastructure",
            "dateLabel": "February 22, 1912",
            "year": 1912,
            "summary": "Following the 1908 Trinity flood, Dallas opened the 5,106-foot reinforced concrete Houston Street Viaduct (photographed under construction Feb. 1, 1911 in SMU GCD #72), guaranteeing all-weather crossing to Oak Cliff.",
            "placeIds": ["place-courthouse-square", "place-union-station"],
            "structureIds": [],
            "geometry": {"type": "Point", "coordinates": [-96.8076, 32.7745]},
            "temporalBounds": tb("exact", 1912, 1912, 1910, 1912, None, None, "Feb. 22, 1912"),
            "confidence": conf("primary_institutional", "corridor_approximate", "exact_date", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-photo-smu-gcd-072-houston-viaduct-1911", "src-smu-1930-fairchild", "src-thc-nrhp"],
        },
        {
            "id": "evt-union-station-opening-1916",
            "title": "Consolidation of Dallas Rail Lines at Union Station",
            "eventType": "infrastructure",
            "dateLabel": "October 14, 1916",
            "year": 1916,
            "summary": "Dallas Union Station opened at 400 S. Houston St, consolidating nine separate railroad terminals and clearing the path to remove Texas & Pacific street-level tracks from Pacific Avenue.",
            "placeIds": ["place-union-station", "place-union-terminal-roundhouse"],
            "structureIds": ["struct-union-station", "struct-union-terminal-roundhouse"],
            "organizationIds": ["org-union-terminal-co"],
            "geometry": {"type": "Point", "coordinates": surv["struct-union-station"]["centroid"]},
            "temporalBounds": tb("exact", 1916, 1916, 1914, 1916, None, None, "Oct. 14, 1916"),
            "confidence": conf("primary_institutional", "footprint_verified", "exact_date", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-sanborn-1921-s1c", "src-smu-1930-fairchild", "src-thc-nrhp"],
        },
        {
            "id": "evt-theater-row-opening-1921",
            "title": "Opening of Majestic & Palace Theatres (Elm Street Theater Row Peak)",
            "eventType": "cultural",
            "dateLabel": "April–June 1921",
            "year": 1921,
            "summary": "Karl Hoblitzelle opened the new Majestic Theatre (April 11, 1921) and the Palace Theatre (June 11, 1921), transforming Elm Street between Akard and Harwood into Texas's premier entertainment corridor.",
            "placeIds": ["place-majestic-theatre", "place-palace-theatre"],
            "structureIds": ["struct-majestic-theatre", "struct-palace-theatre"],
            "organizationIds": ["org-interstate-amusement"],
            "geometry": {"type": "Point", "coordinates": surv["struct-majestic-theatre"]["centroid"]},
            "temporalBounds": tb("exact", 1921, 1921, 1920, 1921, None, None, "Spring 1921"),
            "confidence": conf("primary_institutional", "footprint_verified", "exact_date", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-smu-1930-fairchild", "src-thc-nrhp", "src-tsha-handbook"],
        },
        {
            "id": "evt-oriental-to-baker-1924",
            "title": "Demolition of Oriental Hotel & Construction of Baker Hotel",
            "eventType": "demolition",
            "dateLabel": "1924–1925",
            "year": 1924,
            "endYear": 1925,
            "summary": "The 1893 Victorian Oriental Hotel at Commerce & Akard (Block 78) was razed in 1924 and immediately replaced by the 17-story, 700-room Baker Hotel (opened October 1925).",
            "placeIds": ["place-oriental-baker-site"],
            "structureIds": ["struct-oriental-hotel", "struct-baker-hotel"],
            "organizationIds": ["org-oriental-hotel-co", "org-baker-hotels"],
            "geometry": {"type": "Point", "coordinates": van["struct-baker-hotel"]["centroid"]},
            "temporalBounds": tb("exact", 1924, 1925, 1924, 1924, None, None, "1924–1925"),
            "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-sanborn-1921-s08", "src-smu-1930-fairchild", "src-tsha-handbook"],
        },
        {
            "id": "evt-trinity-diversion-1928",
            "title": "Trinity River Channel Diversion & Levee Floodway Construction",
            "eventType": "infrastructure",
            "dateLabel": "1928–1932",
            "year": 1928,
            "endYear": 1932,
            "summary": "Massive civil engineering project (Ulrickson Plan / Kessler Plan) that shifted the meandering Trinity River half a mile west into a leveed floodway, reclaiming the Old River bed for Dealey Plaza and Industrial Blvd (compare our 1930 vs. 1945 aerials!).",
            "placeIds": ["place-dealey-plaza"],
            "structureIds": [],
            "geometry": {"type": "Point", "coordinates": [-96.8145, 32.7780]},
            "temporalBounds": tb("exact", 1928, 1932, 1928, 1928, None, None, "1928–1932"),
            "confidence": conf("primary_institutional", "corridor_approximate", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-smu-1930-fairchild", "src-smu-1945-usda", "src-tsha-handbook"],
        },
        {
            "id": "evt-pegasus-installation-1934",
            "title": "Installation of Revolving Red Neon Pegasus atop Magnolia Building",
            "eventType": "civic",
            "dateLabel": "1934",
            "year": 1934,
            "summary": "Magnolia Petroleum Company erected the rotating red neon Pegasus atop its 29-story 1922 skyscraper (documented in SMU postcard GCD #45), establishing Dallas's enduring skyline emblem.",
            "placeIds": ["place-magnolia-building"],
            "structureIds": ["struct-magnolia-building"],
            "organizationIds": ["org-magnolia-petroleum"],
            "geometry": {"type": "Point", "coordinates": surv["struct-magnolia-building"]["centroid"]},
            "temporalBounds": tb("exact", 1934, 1934, 1934, 1934, None, None, "1934"),
            "confidence": conf("primary_institutional", "footprint_verified", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-photo-smu-gcd-045-magnolia-pegasus-1938", "src-thc-nrhp"],
        },
        {
            "id": "evt-post-office-demolition-1939",
            "title": "Demolition of 1888 Federal Building & Post Office for Mercantile Tower",
            "eventType": "demolition",
            "dateLabel": "1939",
            "year": 1939,
            "summary": "The 1888 limestone U.S. Post Office and Federal Courthouse at Ervay & Commerce (Block 96) was razed in 1939, clearing the parcel for the 31-story Art Moderne Mercantile National Bank Building (1943).",
            "placeIds": ["place-mercantile-post-office-site"],
            "structureIds": ["struct-old-federal-post-office", "struct-mercantile-bank"],
            "organizationIds": ["org-us-post-office", "org-mercantile-bank"],
            "geometry": {"type": "Point", "coordinates": van["struct-old-federal-post-office"]["centroid"]},
            "temporalBounds": tb("exact", 1939, 1939, 1939, 1939, None, None, "1939"),
            "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-sanborn-1921-s11", "src-smu-1945-usda", "src-dallas-municipal-archives"],
        },
        {
            "id": "evt-central-expressway-1949",
            "title": "Conversion of H&TC Railroad Corridor into Central Expressway",
            "eventType": "urban_renewal",
            "dateLabel": "1949",
            "year": 1949,
            "summary": "Following removal of the Houston & Texas Central Railroad tracks along downtown's eastern boundary, Dallas opened Central Expressway (U.S. 75), visible as a divided freeway on the 1958 USGS topographic sheet.",
            "placeIds": ["place-dallas-municipal-bldg"],
            "structureIds": [],
            "geometry": {"type": "Point", "coordinates": [-96.7896, 32.7836]},
            "temporalBounds": tb("exact", 1949, 1949, 1946, 1949, None, None, "1949"),
            "confidence": conf("primary_institutional", "corridor_approximate", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-smu-1930-fairchild", "src-usgs-1958-dallas-24k", "src-tsha-handbook"],
        },
        {
            "id": "evt-carnegie-demolition-1954",
            "title": "Demolition of 1901 Carnegie Public Library",
            "eventType": "demolition",
            "dateLabel": "1954",
            "year": 1954,
            "summary": "The 1901 Beaux-Arts Carnegie Library at Commerce & S. Harwood was razed in 1954 during downtown's mid-century modernization wave alongside construction of the adjacent 1956 Statler Hilton.",
            "placeIds": ["place-carnegie-statler-site"],
            "structureIds": ["struct-carnegie-library", "struct-statler-hilton"],
            "organizationIds": ["org-dallas-public-library", "org-hilton-hotels"],
            "geometry": {"type": "Point", "coordinates": van["struct-carnegie-library"]["centroid"]},
            "temporalBounds": tb("exact", 1954, 1954, 1954, 1954, None, None, "1954"),
            "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-sanborn-1921-s11", "src-dallas-municipal-archives"],
        },
        {
            "id": "evt-theater-row-demolitions-1970",
            "title": "Demolition of Palace & Melba Theatres on Elm Street Theater Row",
            "eventType": "demolition",
            "dateLabel": "1970–1973",
            "year": 1970,
            "endYear": 1973,
            "summary": "Loss of the 1921 Palace Theatre (1970) and 1922 Melba/Capri Theatre (1973) erased nearly all of Elm Street Theater Row, sparing only the 1921 Majestic Theatre.",
            "placeIds": ["place-palace-theatre", "place-melba-theatre", "place-majestic-theatre"],
            "structureIds": ["struct-palace-theatre", "struct-melba-theatre"],
            "organizationIds": ["org-interstate-amusement"],
            "geometry": {"type": "Point", "coordinates": van["struct-palace-theatre"]["centroid"]},
            "temporalBounds": tb("exact", 1970, 1973, 1970, 1970, None, None, "1970–1973"),
            "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-dallas-municipal-archives", "src-tsha-handbook"],
        },
        {
            "id": "evt-baker-implosion-1980",
            "title": "Controlled Implosion of the 1925 Baker Hotel",
            "eventType": "demolition",
            "dateLabel": "June 29, 1980",
            "year": 1980,
            "summary": "The 17-story Baker Hotel at 1400 Commerce Street was demolished by controlled implosion on June 29, 1980 (documented in archival photography) to clear the site for Southwestern Bell / One AT&T Plaza.",
            "placeIds": ["place-oriental-baker-site"],
            "structureIds": ["struct-baker-hotel"],
            "organizationIds": ["org-baker-hotels"],
            "geometry": {"type": "Point", "coordinates": van["struct-baker-hotel"]["centroid"]},
            "temporalBounds": tb("exact", 1980, 1980, 1980, 1980, None, None, "June 29, 1980"),
            "confidence": conf("primary_institutional", "parcel_verified", "exact_date", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-photo-wiki-baker-hotel-demolition", "src-dallas-municipal-archives", "src-tsha-handbook"],
        },
        {
            "id": "evt-praetorian-demolition-2013",
            "title": "Demolition of 1909 Praetorian Building",
            "eventType": "demolition",
            "dateLabel": "2013",
            "year": 2013,
            "summary": "Texas's first skyscraper (1607 Main Street, built 1909) was demolished in 2013 after decades of vacancy and structural distress.",
            "placeIds": ["place-praetorian-building"],
            "structureIds": ["struct-praetorian-building"],
            "geometry": {"type": "Point", "coordinates": van["struct-praetorian-building"]["centroid"]},
            "temporalBounds": tb("exact", 2013, 2013, 2013, 2013, None, None, "2013"),
            "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-dallas-municipal-archives", "src-sanborn-1921-s08"],
        },
    ]

    # -------------------------------------------------------------------------
    # 9. MULTI-ERA SUCCESSION EDGES (REPLACED_BY / PRECEDED_BY / ADJACENT_TO)
    # -------------------------------------------------------------------------
    SUCCESSION_PAIRS = [
        ("struct-fourth-courthouse", "struct-old-red-courthouse", "Replaced after 1880/1890 fires", ["src-photo-smu-gcd-001-courthouse-1872", "src-thc-nrhp"], 1892),
        ("struct-old-city-hall-1889", "struct-adolphus-hotel", "1889 City Hall razed 1910 for Adolphus Hotel", ["src-sanborn-1905-s106", "src-sanborn-1921-s07"], 1912),
        ("struct-oriental-hotel", "struct-baker-hotel", "1893 Oriental Hotel razed 1924 for Baker Hotel", ["src-sanborn-1921-s08", "src-smu-1930-fairchild"], 1925),
        ("struct-old-federal-post-office", "struct-mercantile-bank", "1888 Federal Post Office razed 1939 for Mercantile Bank", ["src-sanborn-1921-s11", "src-smu-1945-usda"], 1943),
        ("struct-old-majestic-1905", "struct-titche-goettinger", "1905 Majestic Theatre razed 1929 for Titche-Goettinger", ["src-sanborn-1921-s11", "src-smu-1930-fairchild"], 1929),
        ("struct-cumberland-church-1905", "struct-dallas-hilton-1925", "1st Cumberland Presbyterian site redeveloped as 1925 Dallas Hilton", ["src-sanborn-1905-s108", "src-smu-1930-fairchild"], 1925),
        ("struct-carnegie-library", "struct-statler-hilton", "1901 Carnegie Library razed 1954 alongside Statler Hilton block redevelopment", ["src-sanborn-1921-s11", "src-dallas-municipal-archives"], 1956),
        ("struct-gcsf-freight-depot", "struct-santa-fe-terminal", "1887 GC&SF Freight Depot replaced by 1924 Santa Fe Terminal", ["src-sanborn-1905-s106", "src-smu-1930-fairchild"], 1924),
    ]
    for old_id, new_id, lbl, srcs, yr in SUCCESSION_PAIRS:
        t_edge = tb("exact", yr, yr, yr, yr, None, None, str(yr))
        add_edge("REPLACED_BY", old_id, new_id, lbl, srcs, t_edge)
        add_edge("PRECEDED_BY", new_id, old_id, f"Preceded on site by {old_id}", srcs, t_edge)

    # Additional replacement links to contemporary OSM replacements where present in contextual_osm_buildings
    osm_ids_present = {s["id"] for s in structures}
    EXTRA_REPLACEMENTS = [
        ("struct-baker-hotel", "struct-osm-068", "1925 Baker Hotel imploded 1980 for One AT&T Plaza / Whitacre Tower", ["src-photo-wiki-baker-hotel-demolition", "src-osm-2026-buildings"], 1984),
        ("struct-praetorian-building", "struct-osm-231", "1909 Praetorian Building razed 2013; parcel rebuilt as Forty Five Ten", ["src-dallas-municipal-archives", "src-osm-2026-buildings"], 2016),
        ("struct-palace-theatre", "struct-osm-115", "1921 Palace Theatre razed 1970 for First International / Santander Tower", ["src-dallas-municipal-archives", "src-osm-2026-buildings"], 1974),
        ("struct-medical-arts-building", "struct-osm-175", "1923 Medical Arts Building razed 1977 for Republic Center Tower II", ["src-dallas-municipal-archives", "src-osm-2026-buildings"], 1980),
        ("struct-hotel-southland", "struct-osm-027", "1909 Hotel Southland razed ca. 1967 for One Main / Renaissance Tower block", ["src-sanborn-1921-s07", "src-osm-2026-buildings"], 1974),
    ]
    for old_id, new_id, lbl, srcs, yr in EXTRA_REPLACEMENTS:
        if new_id in osm_ids_present:
            t_edge = tb("exact", yr, yr, yr, yr, None, None, str(yr))
            add_edge("REPLACED_BY", old_id, new_id, lbl, srcs, t_edge)
            add_edge("PRECEDED_BY", new_id, old_id, "Built on cleared site of vanished landmark", srcs, t_edge)

    # Key adjacency & civic lineage edges
    add_edge("ADJACENT_TO", "struct-adolphus-hotel", "struct-baker-hotel", "Rival grand hotels facing across Commerce & Akard (1925–1980)", ["src-photo-wiki-adolphus-baker-1970s", "src-smu-1930-fairchild"])
    add_edge("ADJACENT_TO", "struct-adolphus-hotel", "struct-magnolia-building", "Facing across S. Akard Street on Commerce St", ["src-sanborn-1921-s07", "src-sanborn-1921-s08"])
    add_edge("ADJACENT_TO", "struct-majestic-theatre", "struct-melba-theatre", "Adjacent Elm Street Theater Row movie palaces (1922–1973)", ["src-smu-1930-fairchild"])
    add_edge("ADJACENT_TO", "struct-wilson-building", "struct-praetorian-building", "Neighbors on Block 76½ (Main & Stone/Ervay)", ["src-sanborn-1921-s08"])
    add_edge("ADJACENT_TO", "struct-old-red-courthouse", "place-dealey-plaza", "Anchoring eastern edge of Dealey Plaza", ["src-smu-1945-usda", "src-thc-nrhp"])

    # -------------------------------------------------------------------------
    # 10. HISTORICAL INFRASTRUCTURE (8 verified corridors)
    # -------------------------------------------------------------------------
    igeoms = extracted["infrastructure_geoms"]
    infrastructure = [
        {
            "id": "infra-old-trinity-channel",
            "name": "Old Channel of the Trinity River (Pre-1930 Meander)",
            "infrastructureType": "river_channel",
            "status": "vanished",
            "geometry": igeoms["infra-old-trinity-channel"],
            "summary": "Original meandering course of the Trinity River running directly past Courthouse Square and Dealey Plaza, clearly photographed in our October 1930 Fairchild aerial just before being filled during the 1928–1932 floodway diversion.",
            "temporalBounds": tb("exact", 1841, 1931, None, 1841, 1930, 1932, "Pre-1841–1931 (diverted)"),
            "confidence": conf("primary_institutional", "corridor_approximate", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-smu-1930-fairchild", "src-tsha-handbook"],
            "relatedPlaceIds": ["place-dealey-plaza", "place-courthouse-square"],
        },
        {
            "id": "infra-trinity-floodway-1932",
            "name": "Dallas Trinity River Floodway Diversion Channel (1932)",
            "infrastructureType": "levee",
            "status": "surviving",
            "geometry": igeoms["infra-trinity-floodway-1932"],
            "summary": "Engineered leveed floodway built 1928–1932 following the catastrophic 1908 flood, rerouting the Trinity River half a mile west of downtown (prominently visible in our 1945 USDA aerial and 1958 USGS topographic quad).",
            "operator": "City of Dallas / Dallas County Flood Control District",
            "temporalBounds": tb("exact", 1932, 2026, 1928, 1932, None, None, "1932–present"),
            "confidence": conf("primary_institutional", "corridor_approximate", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-smu-1945-usda", "src-usgs-1958-dallas-24k", "src-tsha-handbook"],
            "relatedPlaceIds": ["place-dealey-plaza"],
        },
        {
            "id": "infra-htc-railroad-corridor",
            "name": "Houston & Texas Central (H&TC) Railroad Corridor (now Central Expressway)",
            "infrastructureType": "railway",
            "status": "vanished",
            "geometry": igeoms["infra-htc-railroad-corridor"],
            "summary": "Dallas's first trunk railroad (arrived July 16, 1872), running north–south along downtown's eastern edge through Deep Ellum (vividly visible in the 1930 & 1945 aerials) before its right-of-way was converted into Central Expressway in 1949.",
            "operator": "Houston & Texas Central / Southern Pacific",
            "temporalBounds": tb("exact", 1872, 1949, 1872, 1872, 1946, 1949, "1872–1949 (replaced by U.S. 75)"),
            "confidence": conf("primary_institutional", "corridor_approximate", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-smu-1930-fairchild", "src-smu-1945-usda", "src-usgs-1958-dallas-24k", "src-tsha-handbook"],
            "relatedPlaceIds": ["place-dallas-municipal-bldg"],
        },
        {
            "id": "infra-tp-pacific-avenue",
            "name": "Texas & Pacific Railway / Pacific Avenue Grade Tracks",
            "infrastructureType": "railway",
            "status": "vanished",
            "geometry": igeoms["infra-tp-pacific-avenue"],
            "summary": "Arriving in 1873, the Texas & Pacific ran freight and passenger trains directly down the middle of Pacific Avenue (explicitly drawn on our 1892, 1905, and 1921 Sanborn sheets!) until tracks were removed in 1923, unleashing commercial skyscrapers like the Medical Arts Building; the corridor now carries DART Light Rail.",
            "operator": "Texas & Pacific Railway",
            "temporalBounds": tb("exact", 1873, 1923, 1873, 1873, 1922, 1923, "1873–1923 (street-grade tracks)"),
            "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-sanborn-1892-s16", "src-sanborn-1905-s04", "src-sanborn-1905-s07", "src-sanborn-1921-s02", "src-sanborn-1921-s1c", "src-tsha-handbook"],
            "relatedPlaceIds": ["place-medical-arts-building", "place-tsbd-plow-bldg"],
        },
        {
            "id": "infra-union-terminal-tracks",
            "name": "Dallas Union Terminal Rail Spine & Wye",
            "infrastructureType": "railway",
            "status": "surviving",
            "geometry": igeoms["infra-union-terminal-tracks"],
            "summary": "Consolidated western rail approach constructed for the 1916 Union Station and passing beneath the 1940 Dealey Plaza Triple Underpass; remains active for Amtrak, TRE, and freight.",
            "operator": "Union Terminal Co. / DART / Union Pacific",
            "temporalBounds": tb("exact", 1916, 2026, 1914, 1916, None, None, "1916–present"),
            "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-sanborn-1921-s1c", "src-smu-1930-fairchild", "src-smu-1945-usda", "src-usgs-1958-dallas-24k", "src-osm-2026-buildings"],
            "relatedPlaceIds": ["place-union-station", "place-union-terminal-roundhouse", "place-dealey-plaza"],
        },
        {
            "id": "infra-houston-street-viaduct",
            "name": "Houston Street Viaduct (1912)",
            "infrastructureType": "viaduct",
            "status": "surviving",
            "geometry": igeoms["infra-houston-street-viaduct"],
            "summary": "5,106-foot reinforced concrete arch viaduct built 1910–1912 across the Trinity floodplain (photographed under construction Feb. 1, 1911 in SMU GCD #72); longest concrete viaduct in the world at completion.",
            "operator": "City of Dallas / Dallas County",
            "temporalBounds": tb("exact", 1912, 2026, 1910, 1912, None, None, "1912–present"),
            "confidence": conf("primary_institutional", "parcel_verified", "exact_date", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-photo-smu-gcd-072-houston-viaduct-1911", "src-smu-1930-fairchild", "src-smu-1945-usda", "src-thc-nrhp"],
            "relatedPlaceIds": ["place-union-station", "place-courthouse-square"],
        },
        {
            "id": "infra-gcsf-murphy-spur",
            "name": "GC&SF Railway Murphy Street Freight Spur",
            "infrastructureType": "railway",
            "status": "vanished",
            "geometry": igeoms["infra-gcsf-murphy-spur"],
            "summary": "Double-track Santa Fe industrial freight spur mapped running straight north down S. Murphy Street into Block 63 on 1905 Sanborn Sheet 106 and 1921 Sheet 7 before freight yards relocated.",
            "operator": "Gulf, Colorado & Santa Fe Railway",
            "temporalBounds": tb("exact", 1887, 1924, 1887, 1887, 1923, 1930, "1887–ca. 1924"),
            "confidence": conf("primary_institutional", "parcel_verified", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-sanborn-1905-s106", "src-sanborn-1921-s07"],
            "relatedPlaceIds": ["place-santa-fe-murphy-site"],
        },
        {
            "id": "infra-interurban-corridor",
            "name": "Texas Electric & Northern Texas Traction Interurban Loop",
            "infrastructureType": "interurban",
            "status": "vanished",
            "geometry": igeoms["infra-interurban-corridor"],
            "summary": "Downtown electric interurban corridor linking the Commerce Street viaduct, the 1916 Interurban Building on Jackson Street, and the Northern Texas Traction Express Terminal on St. Paul (mapped on 1905 Sheet 108 & 1921 Sheet 11) until final interurban abandonment in 1948.",
            "operator": "Texas Electric Railway / Northern Texas Traction Co.",
            "temporalBounds": tb("exact", 1902, 1948, 1902, 1902, 1948, 1948, "1902–1948"),
            "confidence": conf("primary_institutional", "corridor_approximate", "year_documented", "corroborated"),
            "reviewStatus": "corroborated",
            "sourceIds": ["src-sanborn-1905-s108", "src-sanborn-1921-s08", "src-sanborn-1921-s11", "src-tsha-handbook"],
            "relatedPlaceIds": ["place-interurban-building"],
        },
    ]

    # Add infrastructure Evidence Lens claims!
    add_claim(
        subject_id="infra-old-trinity-channel",
        subject_type="infrastructure",
        predicate="diverted_channel_evidence",
        statement="Comparing our georeferenced October 1930 Fairchild aerial against the 1945 USDA aerial documents the complete elimination of the Old Trinity River meander west of Dealey Plaza and its replacement by the engineered floodway.",
        source_ids=["src-smu-1930-fairchild", "src-smu-1945-usda"],
        year_range=[1930, 1945],
        sheet_id="dallas_1930_fairchild",
        centroid=[-96.8112, 32.7790],
        caption="Old Trinity River meander visible immediately west of Houston Street in October 1930",
        crop_px=480,
    )
    add_claim(
        subject_id="infra-tp-pacific-avenue",
        subject_type="infrastructure",
        predicate="street_grade_rail_evidence",
        statement="1892 Sheet 16, 1905 Sheets 4 & 7, and 1921 Sheet 2 explicitly show Texas & Pacific Railway tracks running at street grade down the center of Pacific Avenue prior to their 1923 removal.",
        source_ids=["src-sanborn-1905-s07", "src-sanborn-1921-s02"],
        year_range=[1892, 1923],
        sheet_id="sanborn_1905_s07",
        centroid=[-96.7986, 32.7823],
        caption="Texas & Pacific tracks running down center of Pacific Avenue (1905 Sanborn Sheet 7)",
        crop_px=400,
    )
    add_claim(
        subject_id="infra-gcsf-murphy-spur",
        subject_type="infrastructure",
        predicate="rail_spur_evidence",
        statement="1905 Sanborn Sheet 106 maps double Gulf, Colorado & Santa Fe railroad tracks ascending S. Murphy Street straight into the Commerce & Murphy freight depot.",
        source_ids=["src-sanborn-1905-s106"],
        year_range=[1905, 1921],
        sheet_id="sanborn_1905_s106",
        centroid=[-96.8012, 32.7788],
        caption="GC&SF Railroad freight spur tracks entering Block 63 on 1905 Sanborn Sheet 106",
        crop_px=420,
    )
    add_claim(
        subject_id="infra-htc-railroad-corridor",
        subject_type="infrastructure",
        predicate="highway_conversion_evidence",
        statement="The October 1930 Fairchild aerial captures the active Houston & Texas Central rail yard along downtown's eastern margin, while the 1958 USGS Dallas quad shows Central Expressway occupying the same alignment.",
        source_ids=["src-smu-1930-fairchild", "src-usgs-1958-dallas-24k"],
        year_range=[1930, 1958],
        sheet_id="dallas_1958_usgs_24k",
        centroid=[-96.7896, 32.7830],
        caption="Central Expressway replacing the H&TC rail alignment on 1958 USGS 1:24,000 quad",
        crop_px=440,
    )

    # Add street rename claims (real historical Dallas cartographic evidence!)
    add_claim(
        subject_id="dallas-tx",
        subject_type="city",
        predicate="street_renaming_record",
        statement="Comparing 1892 Sanborn Sheet 7 and 1921 Sanborn Sheet 2 against 2026 OSM intersections confirms that North & South Jefferson Street was renamed Record Street, Ray Street became Browder Street, and Masten Street became North St. Paul Street.",
        source_ids=["src-sanborn-1892-s07", "src-sanborn-1905-s107", "src-sanborn-1892-s16", "src-osm-2026-buildings"],
        year_range=[1892, 1921],
        sheet_id="sanborn_1892_s07",
        centroid=[-96.8069, 32.7791],
        caption="'N. & S. JEFFERSON' (modern Record St) on 1892 Sanborn Sheet 7",
        crop_px=420,
    )
    add_claim(
        subject_id="dallas-tx",
        subject_type="city",
        predicate="upstream_georef_correction",
        statement="Visual QA against OSM street intersections revealed an 83.7 m (~1-block northward) registration shift in the upstream UT GeoData GeoTIFF for 1921 Sanborn Sheet 7; Ghost Earth re-georeferenced the sheet with 10 verified intersections in EPSG:32614, reducing combined RMS error to 4.67 m (6.67 m independent checkpoints).",
        source_ids=["src-sanborn-1921-s07", "src-osm-2026-buildings"],
        year_range=[1921, 1921],
        sheet_id="sanborn_1921_s07",
        centroid=[-96.7999, 32.7799],
        caption="Re-georeferenced 1921 Sanborn Sheet 7 aligned to Commerce & Akard (Adolphus Hotel)",
        crop_px=420,
    )

    # -------------------------------------------------------------------------
    # 11. ARCHIVAL PHOTOGRAPHS (23 real local images in public/imagery/photos/)
    # -------------------------------------------------------------------------
    photographs: list[dict[str, Any]] = []

    for slug, iid, yr, dlabel, cam_loc, bearing, certainty, rel_ids in SMU_PHOTO_SPECS:
        rec = smu_gcd_cat[iid]
        local_rel = f"/imagery/photos/{slug}.jpg"
        assert (PUBLIC_PHOTOS / f"{slug}.jpg").exists(), f"Missing photo {local_rel}"
        photographs.append({
            "id": f"photo-{slug.replace('_', '-')}",
            "sourceId": f"src-photo-{slug.replace('_', '-')}",
            "institution": "SMU DeGolyer Library — George W. Cook Dallas/Texas Image Collection",
            "title": rec["title"],
            "dateLabel": dlabel,
            "year": yr,
            "subject": rec["title"].strip("[]"),
            "description": rec.get("description") or rec["title"],
            "cameraLocation": [cam_loc[0], cam_loc[1]] if cam_loc else None,
            "viewBearingDeg": bearing,
            "locationCertainty": certainty,
            "rights": rec["rights"].strip(),
            "sourceUrl": rec["url"],
            "imageUrl": local_rel,
            "thumbnailUrl": local_rel,
            "relatedEntityIds": rel_ids,
            "reviewStatus": "corroborated",
        })

    for fname, wtitle, yr, dlabel, subj, cam_loc, bearing, certainty, rel_ids in WIKI_PHOTO_SPECS:
        assert (PUBLIC_PHOTOS / fname).exists(), f"Missing Wikimedia photo {fname}"
        slug = Path(fname).stem
        w = wiki_cat.get(wtitle, {})
        lic = w.get("license") or "Creative Commons / Public Domain (Wikimedia Commons)"
        artist = clean_attribution(w.get("artist") or "Wikimedia Commons Contributor")
        photographs.append({
            "id": f"photo-{slug.replace('_', '-')}",
            "sourceId": f"src-photo-{slug.replace('_', '-')}",
            "institution": "Wikimedia Commons",
            "title": wtitle.replace("File:", "").rsplit(".", 1)[0],
            "dateLabel": dlabel,
            "year": yr,
            "subject": subj,
            "description": f"{subj}. Photographer/creator: {artist}.",
            "cameraLocation": [cam_loc[0], cam_loc[1]] if cam_loc else None,
            "viewBearingDeg": bearing,
            "locationCertainty": certainty,
            "rights": f"{lic} — Attribution: {artist}",
            "sourceUrl": w.get("descriptionurl") or f"https://commons.wikimedia.org/wiki/{wtitle.replace(' ', '_')}",
            "imageUrl": f"/imagery/photos/{fname}",
            "thumbnailUrl": f"/imagery/photos/{fname}",
            "relatedEntityIds": rel_ids,
            "reviewStatus": "corroborated",
        })

    # -------------------------------------------------------------------------
    # 12. ASSEMBLE FULL DATASET & SAVE
    # -------------------------------------------------------------------------
    city_bbox = list(
        extracted.get("city_exploration_bbox")
        or extracted["study_bbox"]
    )
    # Grow the city window if a published sheet, including the north 1930 frame, extends past it.
    for sid in ("dallas_1930_fairchild_north", "dallas_1958_usgs_24k", "dallas_1930_fairchild"):
        b = sheet_lookup[sid]["bounds"]
        city_bbox[0] = min(city_bbox[0], b[0])
        city_bbox[1] = min(city_bbox[1], b[1])
        city_bbox[2] = max(city_bbox[2], b[2])
        city_bbox[3] = max(city_bbox[3], b[3])
    city_module = {
        "id": "dallas-tx",
        "name": "Dallas",
        "subtitle": "The City Beneath the City (1892–Present)",
        "region": "Texas",
        "country": "United States",
        "crs": "EPSG:4326",
        "centroid": [-96.805, 32.8],
        "bbox": city_bbox,
        "downtownStudyBbox": list(extracted["study_bbox"]),
        "studyAreaDescription": (
            "City-scale exploration uses the 1958 USGS Dallas 7.5′ quadrangle crop "
            "(approx. −96.86..−96.75, 32.745..32.855) for mid-century streets and infrastructure. "
            "Sanborn plates and the downtown Fairchild/USDA frames are densest over the research core "
            "(Trinity Floodway / Houston Street west, the Deep Ellum frame up to about Ross Avenue, "
            "former H&TC / Central Expressway east, Young Street / Union Station south). "
            "A second October 1930 Fairchild frame continues north from that edge across McKinney and Cedar Springs. "
            "Outside a coverage polygon the map is unobserved, not demolished."
        ),
        "defaultYear": 1958,
        "historicalCorridors": [
            "Elm Street / Theater Row",
            "Main Street Commercial Spine",
            "Commerce Street Hotel & Civic Corridor",
            "Houston Street / Courthouse & Rail Edge",
            "Pacific Avenue Rail Corridor",
        ],
        "streetRenameNotes": [
            {
                "historicalName": "North & South Jefferson Street",
                "modernName": "North & South Record Street",
                "effectiveYear": 1929,
                "notes": "Mapped as N./S. Jefferson on 1892 Sheet 7, 1905 Sheet 4, and 1921 Sheet 2; renamed Record Street to avoid confusion with Oak Cliff's Jefferson Boulevard.",
                "sourceId": "src-sanborn-1892-s07",
            },
            {
                "historicalName": "Ray Street",
                "modernName": "Browder Street (north of Jackson)",
                "notes": "Shown as Ray Street between Commerce and Jackson on 1905 Sanborn Sheet 107; unified with Browder Street by 1921 Sheet 8.",
                "sourceId": "src-sanborn-1905-s107",
            },
            {
                "historicalName": "Masten Street",
                "modernName": "North St. Paul Street",
                "notes": "Mapped as Masten Street north of Pacific Avenue on 1892 Sanborn Sheet 16 and 1921 Sheet 1c; later unified into N. St. Paul Street.",
                "sourceId": "src-sanborn-1892-s16",
            },
            {
                "historicalName": "H&TC Railroad / Central Avenue",
                "modernName": "Central Expressway (U.S. 75)",
                "effectiveYear": 1949,
                "notes": "Original 1872 Houston & Texas Central rail corridor replaced by Central Expressway in 1949 (visible on 1958 USGS quad).",
                "sourceId": "src-usgs-1958-dallas-24k",
            },
        ],
    }

    dataset = {
        "schemaVersion": "1.0.0",
        "generatedAt": RECORD_TIME,
        "city": city_module,
        "sources": sources,
        "epochs": epochs,
        "mapSheets": map_sheets,
        "places": places,
        "structures": structures,
        "organizations": organizations,
        "occupancies": occupancies,
        "observations": observations,
        "events": events,
        "claims": claims,
        "edges": edges,
        "photographs": photographs,
        "infrastructure": infrastructure,
        "coveragePolygons": coverage_polygons,
    }

    validated_path = VALIDATED_DIR / "dallas-core.json"
    public_path = PUBLIC_DATASETS / "dallas-core.json"
    serialized = json.dumps(dataset, indent=2)
    validated_path.write_text(serialized)
    shutil.copy2(validated_path, public_path)

    vanished_count = sum(1 for s in structures if s["status"] == "vanished")
    crops_count = sum(1 for c in claims if c.get("evidenceRegion"))
    print(f"Published dataset -> {validated_path} & {public_path} ({len(serialized)/1024:.1f} KB)")
    print(
        f"Summary: sources={len(sources)}, epochs={len(epochs)}, mapSheets={len(map_sheets)}, "
        f"places={len(places)}, structures={len(structures)} (vanished={vanished_count}), "
        f"orgs={len(organizations)}, occupancies={len(occupancies)}, obs={len(observations)}, "
        f"events={len(events)}, claims={len(claims)} (with crop={crops_count}), "
        f"edges={len(edges)}, photos={len(photographs)}, infra={len(infrastructure)}, "
        f"coveragePolygons={len(coverage_polygons)}"
    )


if __name__ == "__main__":
    main()
