#!/usr/bin/env python3
"""Download curated, verified primary archival rasters and historic photographs
for Ghost Earth — Dallas (1892–Present) with SHA-256 checksums and rights tracking.
"""

from __future__ import annotations

import hashlib
import json
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import httpx

RAW_SANBORN = Path("data/raw/sanborn_geotiffs")
RAW_SMU_1945 = Path("data/raw/smu_1945")
RAW_USGS = Path("data/raw/usgs_topo")
PUB_PHOTOS = Path("public/imagery/photos")
MANIFESTS = Path("data/manifests")

for d in (RAW_SANBORN, RAW_SMU_1945, RAW_USGS, PUB_PHOTOS, MANIFESTS):
    d.mkdir(parents=True, exist_ok=True)

HEADERS = {"User-Agent": "GhostEarthHistoricalGIS/0.1 (non-commercial research)"}

CURATED_SANBORN = [
    # 1892
    ("sanborn_1892_s07", 1892, "Sheet 7", "utlmaps:a4b7af9b-0642-4fa8-a8b6-4b96d2b762d2"),
    ("sanborn_1892_s16", 1892, "Sheet 16", "utlmaps:13bfc976-db7f-4116-9d63-d0d4947163b4"),
    # 1905 (contiguous Main-Elm-Commerce spine: Houston -> Harwood)
    ("sanborn_1905_s04", 1905, "Sheet 4", "utlmaps:23ae2e16-8fd0-4d6b-b128-0f226a64721d"),
    ("sanborn_1905_s07", 1905, "Sheet 7", "utlmaps:ef4b3dba-4957-4bac-8b75-a6cf504ceebd"),
    ("sanborn_1905_s106", 1905, "Sheet 106", "utlmaps:a2f27190-351c-4be6-91e4-0e199e279c8f"),
    ("sanborn_1905_s107", 1905, "Sheet 107", "utlmaps:d85c3ee8-e66c-4e00-9f35-e950c2c709cd"),
    ("sanborn_1905_s108", 1905, "Sheet 108", "utlmaps:c442318c-0417-44c6-844c-b7c0da5ffac4"),
    # 1921 (same downtown spine 16 years later + overview sheet 1c)
    ("sanborn_1921_s02", 1921, "Sheet 2", "utlmaps:83b7c53d-84df-4f1a-b8f7-e6a498a12a1e"),
    ("sanborn_1921_s07", 1921, "Sheet 7", "utlmaps:d761a9a2-fca1-4c78-8132-5d15860b77b6"),
    ("sanborn_1921_s08", 1921, "Sheet 8", "utlmaps:28296760-5b97-4934-bd05-9eb5a191bce4"),
    ("sanborn_1921_s11", 1921, "Sheet 11", "utlmaps:d0a4e160-9035-4bf4-ab07-7f6003e20c58"),
    ("sanborn_1921_s1c", 1921, "Sheet 1c", "utlmaps:47469cd1-ed11-492c-ac51-bc73c2c98199"),
]

CURATED_SMU_GCD_PHOTOS = [
    ("smu_gcd_001_courthouse_1872", "1"),
    ("smu_gcd_010_main_st_george_1900", "10"),
    ("smu_gcd_012_elm_st_1900", "12"),
    ("smu_gcd_014_main_st_1900", "14"),
    ("smu_gcd_043_opera_house_block_1910", "43"),
    ("smu_gcd_044_oriental_hotel_1908", "44"),
    ("smu_gcd_045_magnolia_pegasus_1938", "45"),
    ("smu_gcd_059_elm_stone_ervay_1900", "59"),
    ("smu_gcd_060_main_austin_market_1900", "60"),
    ("smu_gcd_062_akard_pacific_1898", "62"),
    ("smu_gcd_063_federal_post_office_1906", "63"),
    ("smu_gcd_064_gaston_commerce_1910", "64"),
    ("smu_gcd_066_wilson_bldg_construction_1902", "66"),
    ("smu_gcd_072_houston_viaduct_1911", "72"),
    ("smu_gcd_084_dallas_skyline_1914", "84"),
]


def sha256_file(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def download_file(url: str, dest: Path, timeout: float = 120.0) -> dict:
    if dest.exists() and dest.stat().st_size > 10000:
        return {
            "ok": True,
            "cached": True,
            "path": str(dest),
            "bytes": dest.stat().st_size,
            "sha256": sha256_file(dest),
            "url": url,
        }
    with httpx.Client(follow_redirects=True, headers=HEADERS, timeout=timeout) as client:
        with client.stream("GET", url) as r:
            if r.status_code != 200:
                return {"ok": False, "status": r.status_code, "url": url}
            tmp = dest.with_suffix(dest.suffix + ".part")
            with tmp.open("wb") as f:
                for chunk in r.iter_bytes(65536):
                    f.write(chunk)
            tmp.rename(dest)
    return {
        "ok": True,
        "cached": False,
        "path": str(dest),
        "bytes": dest.stat().st_size,
        "sha256": sha256_file(dest),
        "url": url,
    }


def main() -> None:
    catalog = {
        rec["id"]: rec
        for rec in json.loads((MANIFESTS / "ut_sanborn_downtown_catalog.json").read_text())
    }
    gcd_records = {
        str(rec["item_id"]): rec
        for rec in json.loads((MANIFESTS / "smu_george_cook_dallas.json").read_text())
    }
    wiki_data = json.loads((MANIFESTS / "wikimedia_landmarks_enriched.json").read_text())
    wiki_files = wiki_data.get("files", {})

    jobs: list[tuple[str, str, Path, dict]] = []

    # 1. Sanborn GeoTIFFs
    for slug, yr, sheet_lbl, uid in CURATED_SANBORN:
        rec = catalog.get(uid)
        if not rec or not rec.get("cog_url"):
            print(f"[WARN] Missing UT catalog entry for {uid}")
            continue
        jobs.append(
            (
                f"sanborn:{slug}",
                rec["cog_url"],
                RAW_SANBORN / f"{slug}.tif",
                {"kind": "sanborn_geotiff", "year": yr, "sheet": sheet_lbl, "ut_id": uid, "meta": rec},
            )
        )

    # 2. SMU 1945 USDA Aerials (Downtown Dallas unlabeled id=2, labeled id=21)
    jobs.append(
        (
            "smu_1945:agr_002_unlabeled",
            "https://digitalcollections.smu.edu/digital/iiif/agr/2/full/2800,/0/default.jpg",
            RAW_SMU_1945 / "agr_002_downtown_1945_unlabeled.jpg",
            {"kind": "smu_1945_aerial", "item_id": "2", "source_url": "https://digitalcollections.smu.edu/digital/collection/agr/id/2"},
        )
    )
    jobs.append(
        (
            "smu_1945:agr_021_labeled",
            "https://digitalcollections.smu.edu/digital/iiif/agr/21/full/2200,/0/default.jpg",
            RAW_SMU_1945 / "agr_021_downtown_1945_labeled.jpg",
            {"kind": "smu_1945_aerial_ref", "item_id": "21", "source_url": "https://digitalcollections.smu.edu/digital/collection/agr/id/21"},
        )
    )

    # 3. USGS 1958 1:24,000 Dallas Quad GeoTIFF (public domain!)
    jobs.append(
        (
            "usgs_1958:dallas_24k",
            "https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/GeoTIFF/TX/TX_Dallas_122222_1958_24000_geo.tif",
            RAW_USGS / "TX_Dallas_122222_1958_24000_geo.tif",
            {"kind": "usgs_topo_1958", "year": 1958, "scale": "1:24000"},
        )
    )

    # 4. SMU George W. Cook historical photographs (15 archival photos!)
    for slug, iid in CURATED_SMU_GCD_PHOTOS:
        rec = gcd_records.get(iid, {})
        url = f"https://digitalcollections.smu.edu/digital/iiif/gcd/{iid}/full/1200,/0/default.jpg"
        jobs.append(
            (
                f"photo_smu:{slug}",
                url,
                PUB_PHOTOS / f"{slug}.jpg",
                {"kind": "archival_photo", "institution": "SMU DeGolyer Library — George W. Cook Dallas/Texas Image Collection", "meta": rec},
            )
        )

    # 5. Curated Wikimedia Commons historic landmark photographs (Public Domain / CC)
    wiki_picks = [
        ("wiki_adolphus_baker_1970s", "File:Adolphus and Baker Hotel.png"),
        ("wiki_union_station_1967", "File:ATSF 326 with Train 116, the Dallas section of the Texas Chief, departing Dallas, Texas Union Terminal (a wiil join the Ft. Worth Houston main section of Train 16 at Gainesville) on March 25, 1967 (30834359224).jpg"),
    ]
    # Also pick any historical-looking photos from our enriched Wikimedia landmark catalog
    for title, info in wiki_files.items():
        tl = title.lower()
        if any(
            k in tl
            for k in (
                "old_red",
                "old red",
                "dealey",
                "majestic",
                "magnolia",
                "praetorian",
                "baker",
                "oriental",
                "sanger",
                "wilson",
                "interurban",
                "mercantile",
                "municipal",
                "depository",
                "statler",
                "adolphus",
            )
        ):
            if info.get("thumburl") and len(wiki_picks) < 12:
                slug = "wiki_" + "".join(c if c.isalnum() else "_" for c in title.replace("File:", "").rsplit(".", 1)[0].lower())[:42]
                if slug not in {p[0] for p in wiki_picks} and title not in {p[1] for p in wiki_picks}:
                    wiki_picks.append((slug, title))

    for slug, title in wiki_picks:
        info = wiki_files.get(title)
        if not info:
            continue
        url = info.get("thumburl") or info.get("url")
        if not url:
            continue
        ext = ".png" if url.lower().endswith(".png") else ".jpg"
        jobs.append(
            (
                f"photo_wiki:{slug}",
                url,
                PUB_PHOTOS / f"{slug}{ext}",
                {"kind": "wikimedia_photo", "title": title, "meta": info},
            )
        )

    print(f"Starting parallel download of {len(jobs)} curated archival assets...", flush=True)
    results = {}
    with ThreadPoolExecutor(max_workers=5) as ex:
        fut_map = {ex.submit(download_file, url, dest): (key, meta) for key, url, dest, meta in jobs}
        for fut in as_completed(fut_map):
            key, meta = fut_map[fut]
            res = fut.result()
            results[key] = {**res, "meta_summary": {k: v for k, v in meta.items() if k != "meta"}}
            if res.get("ok"):
                mb = res["bytes"] / (1024 * 1024)
                print(f"  [OK] {key:42s} ({mb:5.2f} MB){' [cached]' if res.get('cached') else ''}", flush=True)
            else:
                print(f"  [FAIL] {key:42s} -> {res}", flush=True)

    log_path = MANIFESTS / "source_acquisition_log.json"
    log_path.write_text(
        json.dumps(
            {"retrieved_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "assets": results},
            indent=2,
        )
    )
    ok_count = sum(1 for v in results.values() if v.get("ok"))
    print(f"\nDONE: {ok_count}/{len(results)} archival assets acquired -> {log_path}")


if __name__ == "__main__":
    main()
