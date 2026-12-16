#!/usr/bin/env python3
"""Catalog all UT GeoData downtown Dallas Sanborn sheets, SMU 1945 aerials (agr),
and SMU George W. Cook Dallas historic photographs (gcd) before downloading rasters.
"""

from __future__ import annotations

import json
import time
import xml.etree.ElementTree as ET
from pathlib import Path

import httpx

MANIFESTS = Path("data/manifests")
MANIFESTS.mkdir(parents=True, exist_ok=True)

HEADERS = {"User-Agent": "GhostEarthHistoricalGIS/0.1 (non-commercial research)"}


def catalog_ut_sanborn_downtown(client: httpx.Client) -> list[dict]:
    # Query Downtown Dallas bbox + also check what years exist for Dallas across all 578 sheets
    r = client.get(
        "https://geodata.lib.utexas.edu/catalog.json",
        params={"q": "Sanborn Dallas", "bbox": "-96.810 32.776 -96.793 32.784", "per_page": "100"},
        timeout=30.0,
    )
    r.raise_for_status()
    items = r.json().get("data", [])
    print(f"[UT GeoData] Downtown bbox returned {len(items)} Sanborn sheets", flush=True)

    # Also check specifically for 1885, 1888, 1899 Dallas in UT GeoData
    extra_ids = set()
    for yr in ("1885", "1888", "1892", "1899"):
        ry = client.get(
            "https://geodata.lib.utexas.edu/catalog.json",
            params={"q": f"Sanborn Dallas {yr}", "bbox": "-96.814 32.773 -96.788 32.789", "per_page": "50"},
            timeout=25.0,
        )
        if ry.status_code == 200:
            ydata = ry.json().get("data", [])
            print(f"  Year {yr} in study area: {len(ydata)} sheets", flush=True)
            for it in ydata:
                if it["id"] not in {x["id"] for x in items} and it["id"] not in extra_ids:
                    items.append(it)
                    extra_ids.add(it["id"])
        time.sleep(0.2)

    records = []
    for it in items:
        uid = it["id"]
        rr = client.get(f"https://geodata.lib.utexas.edu/catalog/{uid}/raw.json", timeout=20.0)
        if rr.status_code != 200:
            continue
        raw = rr.json()
        refs = json.loads(raw.get("dct_references_s", "{}")) if isinstance(raw.get("dct_references_s"), str) else {}
        records.append(
            {
                "id": uid,
                "title": raw.get("dct_title_s"),
                "year": (raw.get("gbl_indexYear_im") or [None])[0] if isinstance(raw.get("gbl_indexYear_im"), list) else raw.get("gbl_indexYear_im"),
                "issued": raw.get("dct_issued_s"),
                "provider": raw.get("schema_provider_s"),
                "rights": raw.get("dct_rights_sm"),
                "access_rights": raw.get("dct_accessRights_s"),
                "min_x": raw.get("solr_bboxtype__minX"),
                "min_y": raw.get("solr_bboxtype__minY"),
                "max_x": raw.get("solr_bboxtype__maxX"),
                "max_y": raw.get("solr_bboxtype__maxY"),
                "catalog_url": refs.get("http://schema.org/url"),
                "cog_url": refs.get("http://schema.org/downloadUrl") or refs.get("https://github.com/cogeotiff/cog-spec"),
            }
        )
        time.sleep(0.1)

    records.sort(key=lambda x: (x["year"] or 9999, x["title"] or ""))
    (MANIFESTS / "ut_sanborn_downtown_catalog.json").write_text(json.dumps(records, indent=2))
    by_year: dict[str, int] = {}
    for rec in records:
        y = str(rec["year"])
        by_year[y] = by_year.get(y, 0) + 1
    print(f"[UT GeoData] Cataloged {len(records)} sheets by year: {by_year}", flush=True)
    return records


def catalog_smu_set(client: httpx.Client, set_spec: str, out_name: str, max_pages: int = 3) -> list[dict]:
    ns = {"oai": "http://www.openarchives.org/OAI/2.0/", "dc": "http://purl.org/dc/elements/1.1/"}
    records = []
    token = None
    for page in range(max_pages):
        url = (
            f"https://digitalcollections.smu.edu/oai/oai.php?verb=ListRecords&resumptionToken={token}"
            if token
            else f"https://digitalcollections.smu.edu/oai/oai.php?verb=ListRecords&metadataPrefix=oai_dc&set={set_spec}"
        )
        print(f"[SMU OAI] {set_spec} page {page + 1}...", flush=True)
        r = client.get(url, timeout=30.0)
        if r.status_code != 200:
            break
        root = ET.fromstring(r.text)
        for rec in root.findall(".//oai:record", ns):
            meta = rec.find(".//oai:metadata", ns)
            if meta is None:
                continue
            titles = [e.text for e in meta.findall(".//dc:title", ns) if e.text]
            dates = [e.text for e in meta.findall(".//dc:date", ns) if e.text]
            descs = [e.text for e in meta.findall(".//dc:description", ns) if e.text]
            rights = [e.text for e in meta.findall(".//dc:rights", ns) if e.text]
            creators = [e.text for e in meta.findall(".//dc:creator", ns) if e.text]
            idents = [e.text for e in meta.findall(".//dc:identifier", ns) if e.text]
            item_url = next((i for i in idents if "contentdm" in i or "smu.edu" in i), None)
            item_id = item_url.rstrip("/").split("/")[-1] if item_url and "/id/" in item_url else None
            records.append(
                {
                    "set": set_spec,
                    "item_id": item_id,
                    "title": titles[0] if titles else "",
                    "dates": dates,
                    "creators": creators,
                    "description": " ".join(descs)[:500],
                    "rights": rights[0] if rights else "",
                    "url": f"https://digitalcollections.smu.edu/digital/collection/{set_spec}/id/{item_id}" if item_id else item_url,
                    "iiif_url": f"https://digitalcollections.smu.edu/digital/iiif/{set_spec}/{item_id}/full/1400,/0/default.jpg" if item_id else None,
                }
            )
        rt = root.find(".//oai:resumptionToken", ns)
        token = rt.text.strip() if rt is not None and rt.text and rt.text.strip() else None
        if not token:
            break
        time.sleep(0.3)

    (MANIFESTS / out_name).write_text(json.dumps(records, indent=2))
    print(f"  -> {len(records)} records saved to {out_name}", flush=True)
    return records


def main() -> None:
    with httpx.Client(follow_redirects=True, headers=HEADERS) as client:
        catalog_ut_sanborn_downtown(client)
        catalog_smu_set(client, "agr", "smu_1945_usda_aerials.json", max_pages=2)
        catalog_smu_set(client, "gcd", "smu_george_cook_dallas.json", max_pages=2)
        catalog_smu_set(client, "mav", "smu_misc_aerials.json", max_pages=1)


if __name__ == "__main__":
    main()
