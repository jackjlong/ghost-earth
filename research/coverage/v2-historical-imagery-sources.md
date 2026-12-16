# Dallas V2 Historical Imagery Source Research

Measured from `public/datasets/dallas-core.json`, on-disk rasters, SMU/USGS live endpoints, TxGIO docs, Esri Wayback docs. No fabricated RMS or extents.

## (a) Coverage we already have

### Study box
City bbox `[-96.822, 32.768, -96.782, 32.793]` ≈ **10.42 km²**.

### Published map-sheet coverage polygons (from dataset)

| Asset | Coverage polygon ID | Area (coverage polygon) | Bounds (WGS84) |
| --- | --- | --- | --- |
| `dallas_1930_fairchild.webp` | `cov-dallas-1930-fairchild` | **3.626 km²** (manifest `coverageAreaM2` 3.617 km²) | `[-96.81399, 32.77200, -96.78750, 32.78548]` |
| `dallas_1945_usda.webp` | `cov-dallas-1945-usda` | **3.401 km²** (manifest 3.393 km²) | `[-96.81550, 32.77050, -96.78650, 32.78194]` |
| `dallas_1958_usgs_24k.webp` | `cov-dallas-1958-usgs-24k` | **4.334 km²** | `[-96.81400, 32.77300, -96.78800, 32.78900]` |

Sanborn plates are ~0.09–0.15 km² each; 1921 sheet 1c overview ≈ 2.03 km².

### On-disk but not fully shipped
- `data/raw/usgs_topo/TX_Dallas_122222_1958_24000_geo.tif` (15.8 MB): full 7.5′ sheet.
  - Catalog neatline bbox `[-96.875, 32.75, -96.75, 32.875]` ≈ **162.7 km²**.
  - Measured WGS84 file bbox (includes map collar) ≈ **230.6 km²**.
  - Published webp is a downtown crop (~4.3 km²), not the full geotiff.
- Unused Fairchild already downloaded: `dmp051b` / `dmp051a` (north downtown, grid 051) — not georeferenced into `public/imagery/maps/`.
- Unused 1945 labeled twin: `agr_021_*` (same downtown frame as agr/2).

---

## (b) Top actionable sources (verified)

### 1. SMU Fairchild 1930 — county/metro grid (best 1930 aerial expansion)
- **What:** 186 digital records / complete Fairchild set (SMU page: 93 images; labeled+unlabeled pairs). Grid covers Irving → Mountain Creek → Trinity forks → beyond downtown.
- **Browse:** https://digitalcollections.smu.edu/digital/collection/dmp/search  
- **About:** https://www.smu.edu/libraries/locations/special-collections/digital/dmp  
- **Download (works now via IIIF; HTML search is Cloudflare-gated to curl):**
  ```bash
  # info
  curl -OJ "https://digitalcollections.smu.edu/digital/iiif/dmp/<ID>/info.json"
  # max served size observed ~2800px wide
  curl -L -o dmp_<ID>.jpg \
    "https://digitalcollections.smu.edu/digital/iiif/dmp/<ID>/full/2800,/0/default.jpg"
  # or full/full if available
  curl -L -o dmp_<ID>_full.jpg \
    "https://digitalcollections.smu.edu/digital/iiif/dmp/<ID>/full/full/0/default.jpg"
  ```
- **Known IDs (verified IIIF 200):**
  - Downtown Deep Ellum unlabeled/labeled: `168` / `155` (already used)
  - North downtown unlabeled/labeled: `167` / `154` (on disk, unused)
  - Broader grid examples from browse page 1: unlabeled `63–71`, `223`; labeled `84–92`, `224`
  - IIIF `info.json` also 200 for sample ids `100,120,140,160,170,180,190,200,210,220`
- **Rights:** Cite Central University Libraries / SMU; dataset states non-commercial research use. Higher-res prints may require fee via degolyer@smu.edu.
- **Not orthophotos:** each frame needs GCPs (same affine pipeline as dmp052b).

### 2. SMU 1945 USDA / USAAF survey — Dallas County mosaic candidates
- **What:** 16 photograph pairs (32 items in `data/manifests/smu_1945_usda_aerials.json`) spanning DFW NE corner, Oak Cliff, Pleasant Grove, White Rock, Irving, Hutchins, Grand Prairie, Love Field, Highland Park, etc.
- **About:** https://www.smu.edu/libraries/locations/special-collections/digital/agr  
- **Download:**
  ```bash
  curl -L -o agr_<ID>.jpg \
    "https://digitalcollections.smu.edu/digital/iiif/agr/<ID>/full/2800,/0/default.jpg"
  ```
- **Verified IIIF 200** for unlabeled county frames: `agr/0,1,2,3,15,16` (and labeled twins `29,30` etc.). Pixel sizes ~3000×2850.
- **Rights:** Cite Foscue Map Collection, SMU; high-quality version fee via degolyer@smu.edu.
- Only `agr/2` is published today (~3.4 km²).

### 3. USGS Historical Topo GeoTIFFs — metro mosaic, already georeferenced, public domain
Direct S3 URLs (HEAD 200 verified this session):

| Quad | Example GeoTIFF URL |
| --- | --- |
| Dallas 1958 (on disk) | `https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/GeoTIFF/TX/TX_Dallas_122222_1958_24000_geo.tif` |
| Oak Cliff 1958 | `.../TX/TX_Oak%20Cliff_114766_1958_24000_geo.tif` |
| White Rock Lake 1958 | `.../TX/TX_White%20Rock%20Lake_117135_1958_24000_geo.tif` |
| Irving 1959 | `.../TX/TX_Irving_111026_1959_24000_geo.tif` |
| Addison 1959 | `.../TX/TX_Addison_106146_1959_24000_geo.tif` |
| Garland 1959 | `.../TX/TX_Garland_108400_1959_24000_geo.tif` |
| Duncanville 1959 | `.../TX/TX_Duncanville_107723_1959_24000_geo.tif` |
| Hutchins 1958 | `.../TX/TX_Hutchins_110934_1958_24000_geo.tif` |
| Carrollton 1959 | `.../TX/TX_Carrollton_105511_1959_24000_geo.tif` |
| Mesquite 1959 | `.../TX/TX_Mesquite_109732_1959_24000_geo.tif` |
| Rowlett 1959 | `.../TX/TX_Rowlett_116516_1959_24000_geo.tif` |

```bash
# example
curl -L -o TX_Irving_111026_1959_24000_geo.tif \
  "https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/GeoTIFF/TX/TX_Irving_111026_1959_24000_geo.tif"
# spaced names:
curl -L -o "TX_Oak_Cliff_114766_1958_24000_geo.tif" \
  "https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/GeoTIFF/TX/TX_Oak%20Cliff_114766_1958_24000_geo.tif"
```
- Catalog UI: https://ngmdb.usgs.gov/topoview/
- **Rights:** Public Domain (USGS federal work).
- Each 7.5′ neatline ≈ **163 km²**; 6–9 adjacent sheets ≈ metro corridor scale.
- Use for arterials/rail/floodway only (existing stated uncertainty 12.2 m) — not parcel footprints.

### 4. USGS EROS EarthExplorer — free mid/late aerials (NHAP/NAPP/single frames/DOQ)
- Portal: https://earthexplorer.usgs.gov/
- Collections: Aerial Photo Single Frames; NHAP (1980–1989); NAPP (1987–2003); DOQs.
- USGS states medium-resolution digital files downloadable at no cost after free login.
- **Not curl-one-shot:** requires EarthExplorer search/login (or USGS M2M API with account).
- Strong for **~1980s** county aerials; 1940s–1970s single frames exist but are scattered, not a ready Dallas mosaic URL.

### 5. Esri World Imagery Wayback — modern comparison only
- App: https://livingatlas.arcgis.com/wayback/
- Tile pattern: `https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/{releaseNum}/{level}/{row}/{col}`
- Config: `https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json`
- JS helper (Apache-2.0 software): `@esri/wayback-core`
- **Coverage start:** 2014-02-20 (not 1930–1970).
- **License:** Imagery subject to Esri Master Agreement / World Imagery Terms of Use — **not** redistributable as open local assets. Online display typically under Esri basemap/ToU (attribution: Esri, Vantor/Maxar, Earthstar, GIS User Community). Do not vendor tiles into `public/`.

### Dead ends / paid / delayed
- **TxGIO Historical Imagery Archive** (https://geographic.texas.gov/research-distribution-center/historical-imagery-archive.html): 1920s–2000s Texas frames, but **paid** ($15–60 search; $10 scan / $20 georeferenced frame; 3–10 business days). Not session-free.
- **Wikimedia / LOC / Archive.org:** No verified large-area *georeferenced* Dallas aerial mosaic found. UNT Dallas Parks aerials are oblique park views (1945–1997), not city mosaics. Existing wiki catalog in-repo is landmark photos, not orthos.
- **NETR HistoricAerials:** commercial.
- **SMU Lloyd Long `mav` collection:** often copyright-stamped; avoid for open shipping without rights clearance.
- **TNM Access API** timed out from this machine; S3 staged products remain the reliable path.

---

## (c) Session-realistic vs archival delay

### Can do in this session (tools on machine: curl, python, `.venv`+rasterio; no system gdalinfo)
1. **Ship full Dallas 1958 GeoTIFF** already in `data/raw/usgs_topo/` (reproject/crop for web tiles; expand coverage polygon from 4.3 → ~163 km² neatline).
2. **curl adjacent USGS 24k GeoTIFFs** listed above; mosaic/serve as regional 1958–59 topo layer (PD, pre-georeferenced).
3. **Georeference unused `dmp051b`** (north downtown) with existing OSM GCP pipeline → modest northward expansion of 1930 (~+few km², not metro).
4. **Download additional Fairchild + 1945 USDA frames via IIIF** and begin affine georef for a handful of central/Oak Cliff/White Rock frames (download is fast; careful GCP work is the bottleneck).
5. **Optional:** EarthExplorer account + NHAP/NAPP download if login available — late aerial epoch.

### Requires archival / paid delay
- TxGIO scanned+georeferenced 1940s–1970s county film.
- SMU fee-based higher-resolution masters.
- Dallas Municipal Archives physical Fairchild set / negatives (city retains copy negatives; originals not known to exist).
- Full 93-frame Fairchild orthomosaic with measured residuals (multi-day GCP/bundle work).
- True 1950–1975 continuous orthophoto coverage without paid TxGIO or painstaking EarthExplorer single-frame hunting.

---

## (d) Recommended time-machine period set (real coverage only)

| Epoch | Source type | Realistic extent for V2 | Notes |
| ---: | --- | --- | --- |
| 1892 / 1905 / 1921 | Sanborn (UT GeoData COGs) | Downtown blocks | Keep; expand sheets only if needed |
| **1930** | SMU Fairchild IIIF | Expandable toward Dallas County grid | Unrectified; disclose affine residuals |
| **1945** | SMU USDA/USAAF IIIF | Expandable across Dallas County frames | Same rights/fee caveat as today |
| **1958–59** | USGS 7.5′ topo mosaic | Metro (multiple PD GeoTIFFs) | Infrastructure/regional, not footprints; photorevision collar disclosure |
| *(optional)* **~1980–89** | USGS NHAP via EarthExplorer | County aerial | Free medium-res; needs EE login |
| **2014+** | Esri Wayback tiles | Online comparison only | Not local open assets; modern only |
| **2026** | OSM | Study / metro extract | Baseline |

**Practical V2 spine:** `1905 · 1921 · 1930 · 1945 · 1958 · 2026`, with 1930/1945 grown from SMU IIIF and 1958 grown from USGS S3 quads. Do not invent a 1960s/1970s aerial epoch until EarthExplorer frames or TxGIO orders are in hand.

---

## Integrator note (2026-12-16, America/Denver)

The table above describing `dallas_1958_usgs_24k` as a ~4.3 km² downtown crop is **stale relative to V2 branch work**. On `feat/ghost-earth-v2-overhaul-5646` the published 1958 sheet is already a city-scale crop of the same GeoTIFF at approx. WGS84 `[-96.86, 32.745, -96.75, 32.855]` (~126 km²). Full neatline remains on disk at `data/raw/usgs_topo/TX_Dallas_122222_1958_24000_geo.tif` for further expansion. SMU IIIF Fairchild/1945 URLs in this memo remain the primary path for wider aerial epochs.
