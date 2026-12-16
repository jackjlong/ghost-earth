# Rockwall, Texas — Historical Coverage Candidates

Research note for starting a Ghost Earth city module. **No imagery has been published into the explorer yet.** Every item below is a catalog or archive fact with a public access path. Do not treat this list as a claim that Rockwall is already in the product.

Suggested starter city bbox (WGS84 `[minLon, minLat, maxLon, maxLat]`), sized to the Rockwall 7.5′ quad and downtown Sanborn extents rather than the whole county:

```text
[-96.52, 32.88, -96.40, 32.98]
```

Center of present-day Rockwall is approximately `32.931° N, 96.459° W`.

---

## 1. What exists (sourced)

### Sanborn Fire Insurance Maps (UT Perry–Castañeda / GeoData)

Public JPGs at the [UT Sanborn R index](https://maps.lib.utexas.edu/maps/sanborn/r.html) (PCL Map Collection; site archived as of 2021; files still served). Related catalog entries also appear in [UT GeoData](https://geodata.lib.utexas.edu/) (e.g. Rockwall 1900 Sheet 1, Rockwall 1905 Sheet 3).

| Year | Sheets on UT index | Example path |
|------|--------------------|--------------|
| 1900 | 2 | `…/txu-sanborn-rockwall-1900-1.jpg` … `-2.jpg` |
| 1905 | 3 | `…/txu-sanborn-rockwall-1905-1.jpg` … `-3.jpg` |
| 1911 | 4 | `…/txu-sanborn-rockwall-1911-1.jpg` … `-4.jpg` |
| 1934 | 6 | `…/txu-sanborn-rockwall-1934-1.jpg` … `-6.jpg` |

Nearby Sanborn sets on the same index (useful later, not Rockwall city):

- **Royse City** — 1901 (2), 1906 (6), 1911 (6), 1921 (7)

Commercial reprints advertise a 1934 Rockwall complete set; prefer the UT free scans above for pipeline acquisition.

**License / use:** Institutional library scan of public-domain Sanborn plates (publication years ≤ 1934). Confirm UT reuse terms before redistribution; same diligence as Dallas Sanborns.

### USGS Historical Topographic Map Collection (HTMC)

Queried via The National Map Access API (`tnmaccess.nationalmap.gov`) for bbox `[-96.55, 32.85, -96.35, 33.05]`, `datasets=Historical Topographic Maps`, `prodFormats=GeoTIFF`, 2026-12-16. **62 products** touch the bbox; highlights for a Rockwall module:

| Year | Scale | Quad title | Notes |
|------|-------|------------|--------|
| 1891 / 1893 | 1:125,000 | Dallas, TX | Regional; Rockwall is on the eastern edge of the Dallas 125k sheet |
| 1954 / 1958 | 1:250,000 | Dallas / Sherman | Regional context only |
| 1959 | 1:24,000 | Rowlett, TX; Wylie, TX; Mesquite, TX | Adjacent 7.5′ sheets west/southwest of Rockwall |
| 1962 | 1:24,000 | Terrell North, TX | East |
| 1963 | 1:24,000 | **Rockwall, TX**; Royse City, TX; Lavon, TX; Josephine, TX; Forney North, TX | Primary city-scale topo |
| 1985 / 1986 | 1:100,000 | McKinney / Dallas | Mid-scale |
| 1995 | 1:24,000 | Rockwall, TX; Rowlett; Forney North; Mesquite | Later photorevisions |

Example HTMC `sourceId` values for **Rockwall 1:24,000 1963** (multiple editions/formats in the 50-item page): `5a8a5264e4b00f54eb40d91f`, `…d913`, `…d91b`, `…d917`. **Rockwall 1995:** `5a8a5265e4b00f54eb40d923`.

USGS HTMC GeoTIFFs are public domain (US federal work). Same acquisition pattern as Dallas `dallas_1958_usgs_24k`.

### Aerial photography

No Fairchild / SMU downtown aerial frames were confirmed for Rockwall in this pass. Dallas 1930 Fairchild and 1945 USDA frames in the current Dallas module **do not** extend to Rockwall (~35 km east). Treat metro-wide mosaics as **not incorporated** until a specific Rockwall frame is cataloged (SMU, USGS EROS, TxGIO/TNRIS).

Do not imply 1930/1945 aerial coverage for Rockwall from the Dallas dataset.

### Other

- Texas Historical Commission / CLG survey work for Rockwall downtown historic resources exists (grant write-ups); that is survey documentation, not georeferenced map sheets for Ghost Earth.
- OpenFreeMap + USGS National Map Imagery Only (already used for Dallas V2) can serve the modern basemap without a new vendor.

---

## 2. What can actually be incorporated next (ranked)

1. **USGS Rockwall 7.5′ 1963 (and/or 1995) GeoTIFF** — native georeferenced city-scale underlay; mirrors the Dallas 1958 path; honest large-area coverage first.
2. **Sanborn Rockwall 1905 or 1911 sheet set** — densest early downtown detail for footprints and story counts; 1900 is smaller (2 sheets); 1934 is densest but later.
3. **Adjacent 7.5′ topos (Rowlett 1959, Royse City 1963)** — only after Rockwall itself is published; extend coverage without inventing sheets.
4. **Modern basemap** — OpenFreeMap + USGS Imagery Only for 2026 orientation (no fabrication).

---

## 3. What cannot (yet)

- Citywide historical **3D** or structure dossiers — no Rockwall entity graph exists.
- **1930 Fairchild / 1945 USDA** aerials for Rockwall — not evidenced in current catalogs for this note.
- Claiming the Dallas module “covers” Rockwall because of metro proximity — false.
- Publishing Sanborns without georeferencing GCPs and validation (same protocol as Dallas).

---

## 4. Honest limits

- Sanborns cover **downtown Rockwall plates only**, not the modern city footprint or Lake Ray Hubbard shore development.
- 1963 topo is mid-century infrastructure; 1995 adds photorevision — disclose revision years like Dallas 1958/1981.
- This note lists **candidates**, not measured RMS, published webps, or a `rockwall-core.json`.

---

## 5. Suggested first pipeline slice

1. Download HTMC Rockwall 1963 GeoTIFF; record SHA-256 in `data/manifests/`.
2. Crop/publish a webp under `public/imagery/maps/` with coverage polygon = sheet footprint ∩ starter bbox.
3. Acquire UT Sanborn 1911 (4 sheets) into `data/raw/` without overwriting; georeference only after GCPs exist.
4. Do **not** create placeholder structures or fake observation years.
