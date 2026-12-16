# Rockwall, Texas — historical map & aerial coverage candidates

Research draft checked **16 December 2026** against National Map HTMC product API + S3 HEAD requests, UT GeoData catalog/`raw.json`, UT Perry-Castañeda Sanborn index HTML, UNT Portal OAI (`collection:SANBORN`) + IIIF, TxGIO imagery REST services, City of Rockwall ArcGIS Hub, and this repo’s Dallas acquisition patterns (`pipelines/adapters/acquire_dallas_catalog.py`, `pipelines/acquisition/download_curated_assets.py`, `research/coverage/v2-*.md`).

**Rule followed here:** only catalog facts measured this session. No fabricated RMS, no implied citywide aerial mosaic, no claim that a commercial reprint proves a free downloadable sheet.

**Dataset wiring (coverage only):** `public/datasets/rockwall-core.json` catalogs the 1912 USGS neatline source, UNT IIIF Sanborn sheets (1900/1905/1911), and the three UT GeoData COG envelopes that have measured WGS84 bounds. It publishes **no** map-sheet webps, **no** fabricated structures, and **no** mid-century aerial epoch.

---

## Suggested module boxes (WGS84)

| Box | `[minLon, minLat, maxLon, maxLat]` | Degree-span size (mid-lat conversion) | Role |
| --- | --- | ---: | --- |
| **City exploration (recommended default)** | `[-96.50, 32.875, -96.375, 33.0]` | ~11.7 km × 13.9 km, **~163 km²** | Exact USGS **Rockwall 7.5′** neatline. Matches Dallas’s pattern of opening on a topo cell, not a Sanborn plate. |
| **Modern city envelope (Nominatim, 16 Dec 2026)** | `[-96.4952742, 32.8572989, -96.3441763, 32.9824480]` | ~14.1 km × 13.9 km, **~197 km²** | OSM “Rockwall” place bbox. Spills east of the Rockwall quad into **Royse City** / **Forney North** cells. Use only if the module intentionally includes annexed fringe past −96.375. |
| **Downtown research core (suggested)** | `[-96.470, 32.920, -96.450, 32.940]` | ~1.9 km × 2.2 km, **~4.2 km²** | Courthouse square / historic commercial core. Sanborn COG envelopes measured below sit inside this window. |

Courthouse reference point used for imagery probes: **(−96.4597, 32.9312)**.

---

## 1. What exists (measured)

### 1.1 USGS Historical Topographic Map Collection (HTMC) — GeoTIFF on S3

Same path Dallas already uses:

`https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/GeoTIFF/TX/<filename>`

Catalog UI: https://ngmdb.usgs.gov/topoview/  
API used: `https://tnmaccess.nationalmap.gov/api/v1/products?datasets=Historical%20Topographic%20Maps&prodFormats=GeoTIFF&bbox=…`  
**Rights:** U.S. Government work / public domain (USGS).

#### Rockwall-named sheets (neatline `[-96.5, 32.875, -96.375, 33.0]`)

| Edition | Scale | Product GeoTIFF (HEAD 200 this session) | Bytes |
| --- | ---: | --- | ---: |
| **1912** | 1:31,680 | `TX_Rockwall_128280_1912_31680_geo.tif` | 6,782,434 |
| **1912** (second HTMC product id) | 1:31,680 | `TX_Rockwall_128279_1912_31680_geo.tif` | 6,929,775 |
| **1963** | 1:24,000 | `TX_Rockwall_115232_1963_24000_geo.tif` | 9,084,844 |
| **1963** | 1:24,000 | `TX_Rockwall_115233_1963_24000_geo.tif` | 9,835,392 |
| **1963** | 1:24,000 | `TX_Rockwall_115234_1963_24000_geo.tif` | 11,757,136 |
| **1963** | 1:24,000 | `TX_Rockwall_115235_1963_24000_geo.tif` | 10,659,832 |
| **1995** | 1:24,000 | `TX_Rockwall_117617_1995_24000_geo.tif` | 10,168,751 (HEAD; API listed 11,128,795) |

AGSL record for product **115232** (https://geodiscovery.uwm.edu/catalog/usgs-htmc-115232): “Aerial photographs from **1961**; field checked in **1963**; printed in **1966**.” Public-domain mark. Collar of the downloaded GeoTIFF still needs to be read before labeling photorevision vs base year (Dallas already discloses 1981 purple overprint on its 1958 sheet).

Multiple 1963 product IDs for one neatline are normal in HTMC. **Do not ship all four as separate epochs** until collars are compared; pick one after reading the map margins.

#### Adjacent / overlapping topo useful for Rockwall context

| Sheet | Year | Scale | Neatline | Example S3 file (HEAD 200) | Bytes |
| --- | ---: | ---: | --- | --- | ---: |
| **Royse City** | **1919** | 1:62,500 | `[-96.5, 32.75, -96.25, 33.0]` | `TX_Royse%20City_128447_1919_62500_geo.tif` | 5,899,055 |
| Rowlett | 1959 / 1995 | 1:24,000 | `[-96.625, 32.875, -96.5, 33.0]` | e.g. `TX_Rowlett_116516_1959_24000_geo.tif` | 7,382,013 |
| Royse City | 1963 | 1:24,000 | `[-96.375, 32.875, -96.25, 33.0]` | e.g. `TX_Royse%20City_116524_1963_24000_geo.tif` | 8,131,783 |
| Forney North | 1963 / 1995 | 1:24,000 | `[-96.5, 32.75, -96.375, 32.875]` | e.g. `TX_Forney%20North_108150_1963_24000_geo.tif` | 9,394,026 |
| Lavon | 1963 | 1:24,000 | `[-96.5, 33.0, -96.375, 33.125]` | e.g. `TX_Lavon_110337_1963_24000_geo.tif` | 10,061,936 |
| Wylie | 1959 | 1:24,000 | `[-96.625, 33.0, -96.5, 33.125]` | (several product ids in API) | — |
| Mesquite | 1959 / 1995 | 1:24,000 | `[-96.625, 32.75, -96.5, 32.875]` | — | — |
| Farmersville | 1930 | 1:62,500 | `[-96.5, 33.0, -96.25, 33.25]` | `TX_Farmersville_108043_1930_62500_geo.tif` | 3,235,681 |
| Garland | 1959 | 1:62,500 | `[-96.75, 32.75, -96.5, 33.0]` | `TX_Garland_108402_1959_62500_geo.tif` | 6,903,255 |
| Dallas | 1986 | 1:100,000 | `[-97.0, 32.5, -96.0, 33.0]` | several `TX_Dallas_*_1986_100000_geo.tif` | ~20–23 MB |
| Dallas | 1954 / 1958 | 1:250,000 | `[-98.0, 32.0, -96.0, 33.0]` | e.g. `TX_Dallas_109080_1958_250000_geo.tif` | ~19 MB |

**Honest extent note on 19th-century Dallas 1:125,000 sheets:** Dallas 1891/1893 neatlines are `[-97.0, 32.5, -96.5, 33.0]`. Rockwall’s downtown longitude is about **−96.46**, which is **east of −96.5**. Those sheets do **not** cover the Rockwall square. At most they touch the far west fringe of the modern Nominatim city envelope. Do not use them as a Rockwall town map.

**Pre-Lake Ray Hubbard:** the 1912 Rockwall and 1919 Royse City sheets predate the reservoir. That is a historical fact about what the *maps* show; it is not an aerial claim.

Example curl (same pattern as Dallas):

```bash
curl -L -o TX_Rockwall_115232_1963_24000_geo.tif \
  "https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/GeoTIFF/TX/TX_Rockwall_115232_1963_24000_geo.tif"
curl -L -o TX_Rockwall_128280_1912_31680_geo.tif \
  "https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/GeoTIFF/TX/TX_Rockwall_128280_1912_31680_geo.tif"
curl -L -o TX_Royse_City_128447_1919_62500_geo.tif \
  "https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/GeoTIFF/TX/TX_Royse%20City_128447_1919_62500_geo.tif"
```

---

### 1.2 Sanborn Fire Insurance maps — Rockwall

#### Editions listed on UT Perry-Castañeda index (HTML scraped this session)

Index: https://maps.lib.utexas.edu/maps/sanborn/r.html  

| Year | Sheets listed on index | Example path stem |
| ---: | ---: | --- |
| **1900** | 2 | `txu-sanborn-rockwall-1900-{1,2}.jpg` |
| **1905** | 3 | `txu-sanborn-rockwall-1905-{1,2,3}.jpg` |
| **1911** | 4 | `txu-sanborn-rockwall-1911-{1..4}.jpg` |
| **1934** | 6 | `txu-sanborn-rockwall-1934-{1..6}.jpg` |

Direct JPEG GETs from this environment returned a **bot-challenge HTML page**, not image bytes. Treat the index as a **catalog of sheet counts/years**, not as a verified download this session.

#### UNT Portal — full pre-1934 set via OAI + IIIF (verified)

OAI set `collection:SANBORN` lists these **Rockwall** items (rights in IIIF metadata: `pd` / public):

| Year | Sheet | ARK |
| ---: | ---: | --- |
| 1900 | 1 | `ark:/67531/metapth553380` |
| 1900 | 2 | `ark:/67531/metapth550793` |
| 1905 | 1 | `ark:/67531/metapth553233` |
| 1905 | 2 | `ark:/67531/metapth550709` |
| 1905 | 3 | `ark:/67531/metapth551165` |
| 1911 | 1 | `ark:/67531/metapth551263` |
| 1911 | 2 | `ark:/67531/metapth553154` |
| 1911 | 3 | `ark:/67531/metapth551127` |
| 1911 | 4 | `ark:/67531/metapth551501` |

Verified IIIF JPEG (1905 sheet 1):  
`https://texashistory.unt.edu/iiif/ark:/67531/metapth553233/m1/1/full/max/0/default.jpg` → HTTP 200, `image/jpeg`, 304,840 bytes (max derivative ~1500×1789 in manifest).

**1934 is on the PCL index but was not present in the UNT `collection:SANBORN` OAI harvest this session.** Do not invent a UNT ARK for 1934.

#### UT GeoData — already-georeferenced COGs (same path as Dallas Sanborns)

Spatial facet `Rockwall` returns **exactly 3** GeoTIFF/COG records (not the full editions). License: Creative Commons Public Domain Mark 1.0. Auto-georeferenced (UT Libraries histmap tools); residuals are **not** measured here.

| Year | Sheet | Catalog id | Measured envelope (from `raw.json`) | COG (HEAD 200) | Bytes |
| ---: | ---: | --- | --- | --- | ---: |
| 1900 | 1 | `utlmaps:0b7250d5-d0c7-46d2-94b6-f793f8b2ff0c` | `[-96.46138, 32.92892, -96.45763, 32.93250]` | https://curio.lib.utexas.edu/geodata/raster/utlmaps-0b7250d5-d0c7-46d2-94b6-f793f8b2ff0c-cog.tif | 20,460,248 |
| 1905 | 3 | `utlmaps:254a80f6-5708-489b-8e8c-c93da7eba33e` | `[-96.45903, 32.92897, -96.45548, 32.93263]` | https://curio.lib.utexas.edu/geodata/raster/utlmaps-254a80f6-5708-489b-8e8c-c93da7eba33e-cog.tif | 18,963,031 |
| 1911 | 4 | `utlmaps:bfab2506-6ff9-4b39-92bf-ea48e6e730f5` | `[-96.45873, 32.92920, -96.45502, 32.93238]` | https://curio.lib.utexas.edu/geodata/raster/utlmaps-bfab2506-6ff9-4b39-92bf-ea48e6e730f5-cog.tif | 16,575,586 |

Each COG covers roughly **a few downtown blocks** (~0.04 km² degree-span). They are not townwide.

Catalog entry examples:  
https://geodata.lib.utexas.edu/catalog/utlmaps:0b7250d5-d0c7-46d2-94b6-f793f8b2ff0c

#### Library of Congress

LOC collection search/API from this environment returned **HTTP 403** (same class of block noted for Dallas in `v2-coverage-candidates.md`). Commercial reprint sites advertise Rockwall **1911** and **1923** “from LOC.” **1923 is not** on the UT PCL index list scraped here and **not** in the UNT Sanborn OAI harvest. Treat **1923 as unverified for free incorporation** until an LOC item page or institutional scan is opened successfully.

#### Adjacent town (optional later): Royse City Sanborns on UNT OAI

Same OAI harvest: Royse City **1901** (2), **1906** (6), **1911** (6), **1921** (7). Useful if a Rockwall County module expands east; not required for a Rockwall square first cut.

---

### 1.3 SMU Fairchild 1930 / SMU 1945 USDA aerials

Dallas uses:

- Fairchild 1930 (`dmp`) — City of Dallas / Greater Dallas grid out of Love Field ([SMU guide](https://www.smu.edu/libraries/locations/special-collections/digital/dmp)).
- 1945 USDA/USAAF (`agr`) — Dallas County frames ([SMU guide](https://www.smu.edu/libraries/locations/special-collections/digital/agr); local manifest `data/manifests/smu_1945_usda_aerials.json`).

**No Rockwall County frame title, grid id, or IIIF item was verified this session.** Rockwall is east of Dallas County. Do **not** claim Fairchild or the published SMU 1945 set as Rockwall coverage. Extending those grids would require a new SMU item search that returns Rockwall place names—something this note does not have.

---

### 1.4 TxGIO / TNRIS historical imagery

| Source | What was checked | Result for Rockwall |
| --- | --- | --- |
| **Historic_Imagery** ImageServer folder | https://imagery.geographic.texas.gov/server/rest/services/Historic_Imagery?f=json — **31** county/project services | **No** service named Rockwall or Dallas. Coastal/central Texas list matches Dallas research notes. |
| **NHAP81_CIR_75cm** | Point-in-tile `returnCountOnly` at Rockwall courthouse, Harbor, Heath, Royse City, Rowlett edge | **count = 8** at each of 5 points → tiles exist at those samples (not a gap-free county proof). Service copyright string includes USGS/NHAP. ~0.75 m CIR ortho, nominal **1981**. |
| **TOP96_BW_CIR_1m** | Same five points | **count = 8** each. ~1 m, **1996**. |
| **Historical Imagery Archive (frame orders)** | https://geographic.texas.gov/research-distribution-center/historical-imagery-archive.html (also gio.texas.gov mirror) | Statewide film back to 1920s; **paid** search/scan/georef; multi-day turnaround. No free Rockwall County mosaic URL. |

NAIP decades on the same host are contemporary, not historical epochs for Ghost Earth.

---

### 1.5 USGS EROS / EarthExplorer

Portal: https://earthexplorer.usgs.gov/  

Relevant collections (federal, typically free medium-res after login): Aerial Photo Single Frames; NHAP (1980–1989); NAPP (1987–2003); DOQs.  

**No EarthExplorer login was used this session.** There is **no** Rockwall frame list, project code, or scale inventory here. Same limit as Dallas notes: search before paying TxGIO to scan a frame that EROS already digitized.

---

### 1.6 City / county GIS

| Source | URL | Historical imagery? |
| --- | --- | --- |
| City of Rockwall ArcGIS Hub | https://data2018-01-24t211534446z-rockwall.opendata.arcgis.com/ | Contemporary layers listed: Addresses, Buildings, City Limits, Streets, Subdivisions, utilities, interactive apps, static PDFs. **No historical orthophoto or Sanborn layer** advertised on the hub homepage scraped this session. |
| City GIS maps page | https://www.rockwall.com/gismaps.asp | Static/current municipal PDFs. |
| UNT library guide (DFWmaps.com pointer) | https://guides.library.unt.edu/c.php?g=69763&p=452248 | Lists Rockwall among counties with aerials via DFWmaps “Map Themes/Aerial Photographs” — **modern** regional viewer pointer, not a dated archival mosaic inventory. |

Use city GIS for **2020s baseline** (parcels/buildings) after licensing check, not as a substitute for 1900–1960 observation layers.

---

## 2. What can actually be incorporated next (ranked)

Fits this repo’s Dallas stack: PD GeoTIFF curl → optional Sanborn COG/IIIF → disclose coverage polygons → no fake mid-century aerial epoch.

1. **USGS Rockwall 1963 1:24,000 GeoTIFF (one product id after collar read)**  
   Ship as the default city epoch (analogous to Dallas 1958). Coverage polygon = neatline `[-96.5, 32.875, -96.375, 33.0]`. Streets/rails/drainage only; state ~10–15 m class uncertainty until measured. Prefer starting with `115232` only because AGSL already documents 1961 photography / 1963 field check / 1966 print—still read the collar.

2. **USGS Rockwall 1912 1:31,680 GeoTIFF**  
   Early town-and-county topographic context; same neatline as the 7.5′ cell. Excellent pre-suburb / pre-reservoir document. Pick one of the two product ids after collar comparison.

3. **USGS Royse City 1919 1:62,500 GeoTIFF**  
   15′ sheet covering Rockwall + Royse City + south to 32.75°. Regional companion to 1912, not a footprint layer.

4. **UT GeoData Sanborn COGs already georeferenced (1900 s1, 1905 s3, 1911 s4)**  
   Immediate downtown plates via the same `curio.lib.utexas.edu` COG pattern Dallas uses. Tiny coverage polygons; disclose auto-georef origin; re-control if residuals are poor.

5. **UNT IIIF (or later UT) remaining Sanborn sheets for 1900 / 1905 / 1911**  
   Full sheet counts exist digitally (2+3+4). Need GCP work for non-COG sheets. Rights metadata on checked IIIF item: public domain.

6. **Adjacent 7.5′ quads (Rowlett 1959, Royse City 1963, Forney North 1963, Lavon 1963)** if the city box grows or Lake Ray Hubbard shore context is required.

7. **TxGIO NHAP 1981 CIR export** over the Rockwall neatline as the first **photographic ortho** epoch (label **1981**, not 1963). Same ImageServer pattern Dallas research already validated.

8. **Optional:** Rockwall 1995 7.5′ topo; Dallas 1:100k / 1:250k for metro context; OSM/city buildings for a “now” epoch.

---

## 3. What cannot (missing / restricted / out of scope)

| Item | Why |
| --- | --- |
| **SMU Fairchild 1930 over Rockwall** | Not verified; Dallas City / Greater Dallas grid. |
| **SMU 1945 USDA county frames over Rockwall** | Local catalog is Dallas County place-names; no Rockwall frame verified. |
| **Free continuous 1930s–1970s orthomosaic** | No TxGIO Historic_Imagery service for Rockwall/Dallas; TxGIO archive is **paid** order. |
| **EROS frame inventory** | Needs EarthExplorer login + search; not done here. |
| **Sanborn 1923** | Commercial “LOC reprint” claims only; not on UT PCL list or UNT OAI harvest this session. |
| **Sanborn 1934 as a ready COG** | Listed on UT PCL index (6 sheets); **not** in UNT Sanborn OAI; PCL JPEG download bot-gated from this machine; no GeoData COG. |
| **Full GeoData Sanborn editions** | Only **3** Rockwall COGs indexed (one sheet per year 1900/1905/1911). |
| **LOC direct tiles** | HTTP 403 from this environment. |
| **City Hub historical layers** | Not published as such on the open-data homepage checked. |
| **Dallas 1891/1893 1:125k as Rockwall coverage** | Neatline stops at **−96.5**; Rockwall square is east of that line. |
| **Any RMS / footprint area for Rockwall Sanborn COGs beyond envelope math** | Not measured; do not invent. |
| **Claiming NHAP/TOP mosaics are gap-free county coverage** | Only point-sample tile counts. |

---

## 4. Practical first epoch set (real sheets only)

| Epoch | Source | Extent realism |
| ---: | --- | --- |
| **1900 / 1905 / 1911** | Sanborn (COGs where present; IIIF for other sheets after GCP) | Downtown blocks only |
| **1912** | USGS Rockwall 1:31,680 | Full 7.5′ neatline |
| **1919** | USGS Royse City 1:62,500 | Regional 15′ |
| **1963** | USGS Rockwall 1:24,000 | Full neatline (disclose print/photo dates from collar) |
| **1981** (optional) | TxGIO NHAP CIR | Ortho samples confirmed; export still required |
| **1995** (optional) | USGS Rockwall 1:24,000 | Later topo |
| **2026** | OSM (+ city open data if licensed) | Baseline |

Do **not** invent a 1930 Fairchild or 1945 USDA Rockwall epoch until a named frame is in hand.

---

## 5. Honest limits

- Degree-span km² figures are mid-latitude conversions of lon/lat boxes, not surveyed areas.
- HTMC often stores several GeoTIFF product ids per “year”; collars decide base vs photorevision.
- Sanborn COGs are auto-georeferenced by UT; Ghost Earth should restate that and preferably re-control before footprint tracing.
- UNT IIIF max derivatives are web-resolution (~1.5k px on the checked sheet), not print masters.
- Point-in-tile counts ≠ complete mosaics.
- This note is a **coverage catalog**, not an acquisition that has already downloaded Rockwall rasters into `data/raw/` or `public/imagery/`.

---

## 6. Repo fit (Dallas pipelines)

Reuse without new invention:

- USGS: `download_curated_assets.py` S3 HTMC pattern (`prd-tnm.s3.amazonaws.com/.../HistoricalTopo/GeoTIFF/TX/...`).
- Sanborn catalog: `acquire_dallas_catalog.py` → `geodata.lib.utexas.edu/catalog.json` + `/raw.json` → `curio.lib.utexas.edu/geodata/raster/utlmaps-…-cog.tif`.
- Coverage discipline: one coverage polygon per sheet; absence outside the polygon stays **unobserved**; Selected Year ≠ observation year disclosure via `resolveObservationForYear()`.

Search seeds for a future Rockwall catalog script:

```text
https://geodata.lib.utexas.edu/catalog.json?q=Sanborn+Rockwall&per_page=100
https://tnmaccess.nationalmap.gov/api/v1/products?datasets=Historical%20Topographic%20Maps&prodFormats=GeoTIFF&bbox=-96.55,32.85,-96.35,33.05
https://texashistory.unt.edu/oai/?verb=ListRecords&metadataPrefix=oai_dc&set=collection:SANBORN
```
