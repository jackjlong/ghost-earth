# V2 coverage candidates — Dallas beyond the downtown core

Checked 16 December 2026 against files on disk, `public/datasets/dallas-core.json`, the control-point manifests, and live archive endpoints. Areas labeled “degree-span” are the axis-aligned longitude/latitude box converted to meters at the box’s mid-latitude. They are a size check, not a surveyed area and not an RMS. Valid-pixel areas are copied from `data/control-points/processed_rasters_manifest.json` and `processed_aerials_manifest.json`.

## 1. What is already on disk and published

### Study boxes in the published dataset

| Box | WGS84 `[minLon, minLat, maxLon, maxLat]` | Degree-span size |
| --- | --- | ---: |
| City exploration (`city.bbox`) | `[-96.86, 32.745, -96.75, 32.855]` | 10.30 km × 12.20 km, 125.7 km² |
| Downtown research core (`city.downtownStudyBbox`) | `[-96.822, 32.768, -96.782, 32.793]` | 3.75 km × 2.77 km, 10.39 km² |

The city box is the published 1958 USGS crop. The 2026 OpenStreetMap coverage polygon is still the smaller downtown window `[-96.814, 32.773, -96.788, 32.789]`. Ground inside the city box and outside an epoch’s coverage polygon is unobserved for that epoch.

`validateDataset` coverage polygons, 16 total: 1892 ×2, 1905 ×5, 1921 ×5, 1930 ×1, 1945 ×1, 1958 ×1, 2026 ×1.

### Published rasters, measured

| Sheet | Pixels on disk | Bounds (WGS84) | Valid-pixel area | Role |
| --- | --- | --- | ---: | --- |
| `dallas_1958_usgs_24k.webp` | 3026×3600 | `[-96.86, 32.745, -96.75, 32.855]` | 125.72 km² | City streets, rails, levees. Stated uncertainty already published at 12.2 m. Citation in the dataset: 1958 sheet, photorevised 1981, purple overprint from 1978 aerials. |
| `dallas_1930_fairchild.webp` | 2009×1216 | `[-96.8139858, 32.772, -96.7875, 32.7854823]` | 3.62 km² | One Fairchild frame, `dmp052b`. Affine, not an orthophoto. Manifest: 15 controls, 6 checkpoints, combined RMS 5.39 m, max residual 9.90 m, leave-one-out RMS 6.76 m. |
| `dallas_1945_usda.webp` | 2048×961 | `[-96.8155, 32.7705, -96.7865, 32.7819407]` | 3.39 km² | One USDA/USAAF frame, SMU `agr/2`. Affine. Source register: 12 OSM intersections, RMS 5.72 m, max residual 9.60 m. |
| Sanborn plates (12 webp) | about 1700–2050 px on the long side | Each plate’s bounds are in the dataset | 0.128–0.145 km² each, except 1921 sheet 1c at 2.03 km² | Sheet 1c is `partial_block_mapping` (a key sheet). The other eleven are footprint plates on the Main–Elm–Commerce core, the courthouse, and the south side toward Young. |
| Seam mosaics `dallas_1905_sanborn_mosaic.webp`, `dallas_1921_sanborn_mosaic.webp` | 2396×1384 and 2396×1132 | Downtown only | 0.82 km² and 0.60 km² | Alignment products. The explorer draws the plates. |

The raw 1958 GeoTIFF is `data/raw/usgs_topo/TX_Dallas_122222_1958_24000_geo.tif` (15,799,729 bytes, 6900×8063). Its CRS is a NAD27 polyconic; the raster ground sample size stored in the file is 2.032 m. Transforming the file bounds to WGS84, collar included, gives approximately `[-96.8833, 32.7347, -96.7335, 32.8825]`. That is the scan of the sheet, collar and all. The National Map neatline for the Dallas 7.5′ cell is `[-96.875, 32.75, -96.75, 32.875]` (degree-span about 11.7 km × 13.9 km, 162 km²). The published webp is a crop inside that cell, cut off on the west, south, and north (`-96.86` rather than `-96.875`, `32.745` rather than `32.75`, `32.855` rather than `32.875`).

### Raw frames held and not published

1930 Fairchild, `data/raw/smu_1930/`, four JPEGs. Only `dmp052b` is warped.

| File | SMU item | Pixels | Bytes | Status |
| --- | ---: | --- | ---: | --- |
| `dmp052b_downtown_unlabeled.jpg` | [dmp/168](https://digitalcollections.smu.edu/digital/collection/dmp/id/168) | 2800×2277 | 1,718,200 | Published as the 1930 sheet |
| `dmp052a_downtown_labeled.jpg` | [dmp/155](https://digitalcollections.smu.edu/digital/collection/dmp/id/155) | 2199×1789 | 1,088,689 | Same frame, Cearley labels |
| `dmp051b_north_downtown_unlabeled.jpg` | [dmp/167](https://digitalcollections.smu.edu/digital/collection/dmp/id/167) | 2800×2189 | 1,481,231 | On disk, no GCP file, no published bounds |
| `dmp051a_north_downtown_labeled.jpg` | [dmp/154](https://digitalcollections.smu.edu/digital/collection/dmp/id/154) | 2199×1719 | 1,004,142 | Labeled pair of grid 051 |

SMU’s item record for grid 051 calls the sheet “Downtown Dallas,” scale “1 inch = 400 feet” on the original print (1:4,800), part of “Aerial Photographic Map of Greater Dallas Texas.” The local filename says north downtown. There is no measured ground box for grid 051 until it is controlled. IIIF `info.json` for item 167, read this session, reports the same 2800×2189 maximum. The free derivative is the file we already have. The 3200 dpi master is the file SMU offers for a fee.

1945 USDA, `data/raw/smu_1945/`: `agr_002_downtown_1945_unlabeled.jpg` is 2799×2660 (1,507,727 bytes) and `agr_021_downtown_1945_labeled.jpg` is 2199×2090. The catalog `data/manifests/smu_1945_usda_aerials.json` has 32 digital objects. Each description says the frame is one of 16 photographs taken by the USAAF for USDA in 1945 and compiled in 1946, so the 32 rows are labeled/unlabeled pairs. Named subjects in that catalog, which are titles and not measured extents: Northwest Highway and Belt Line (site later called the northeast corner of DFW), Preston Hollow and Love Field, Preston Road and Northwest Highway, White Rock Lake, Irving and Highway 183, Grand Prairie and Mountain Creek Lake, Oak Cliff and Cockrell Hill, downtown with The Cedars, South Dallas, and Kessler Park, a second downtown sheet naming Oak Lawn, Highland Park, University Park, and East Dallas, southeastern Dallas and Pleasant Grove, Ledbetter and Lancaster, Hutchins, and the Trinity south of Love Field.

Rights string already shipped with both aerials: cite Foscue Map Collection, SMU Libraries; a high-quality file may be obtained for a fee from degolyer@smu.edu.

USGS GeoTIFF catalog `data/manifests/usgs_geotiffs.json` lists direct S3 URLs for sheets that are not downloaded: 1891 and 1893 Dallas 1:125,000, 1931 Carrollton 1:62,500, 1954 and 1958 Dallas 1:250,000, 1986 Dallas 1:100,000, 1995 Dallas 1:24,000, and a second 1958 Dallas 1:24,000 product id. The only USGS raster in `data/raw/usgs_topo/` is `TX_Dallas_122222_1958_24000_geo.tif`.

## 2. Ranked acquisition candidates

Ranked for a real gain in ground area past the downtown core, with a path that was checked.

### 1. Adjacent USGS 7.5′ historical quads (ship from S3)

Public domain, U.S. Government work. Already georeferenced GeoTIFFs. The National Map product API, queried this session for `Historical Topographic Maps` / GeoTIFF / `7.5 x 7.5 minute` over `[-97.05, 32.60, -96.55, 33.05]`, returned the cells around the Dallas quad. These four share an edge with the Dallas neatline:

| Quad | Edition used here | Neatline | GeoTIFF | Catalog size |
| --- | --- | --- | --- | ---: |
| Oak Cliff | 1958 | `[-96.875, 32.625, -96.75, 32.75]` | [TX_Oak Cliff_114770_1958_24000_geo.tif](https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/GeoTIFF/TX/TX_Oak%20Cliff_114770_1958_24000_geo.tif) | 13,244,221 |
| White Rock Lake | 1958 | `[-96.75, 32.75, -96.625, 32.875]` | [TX_White Rock Lake_117136_1958_24000_geo.tif](https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/GeoTIFF/TX/TX_White%20Rock%20Lake_117136_1958_24000_geo.tif) | 14,238,406 |
| Irving | 1959 | `[-97.0, 32.75, -96.875, 32.875]` | [TX_Irving_111031_1959_24000_geo.tif](https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/GeoTIFF/TX/TX_Irving_111031_1959_24000_geo.tif) | 12,602,863 |
| Addison | 1959 | `[-96.875, 32.875, -96.75, 33.0]` | [TX_Addison_106148_1959_24000_geo.tif](https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/GeoTIFF/TX/TX_Addison_106148_1959_24000_geo.tif) | 11,279,008 |

HTTP 200 and a matching `Content-Length` were confirmed for Oak Cliff, White Rock Lake, and Addison. Irving’s size is the National Map `sizeInBytes`. A second ring, same API response, is Hutchins 1958 (southeast), Duncanville 1959 (southwest), Garland 1959 (northeast), and Carrollton 1959 (northwest). A 1995 edition exists for several of these cells, including Dallas.

AGSL’s records for the same product ids say Oak Cliff 1958, Addison 1959, and Irving 1959 were photo-revised in 1981 (printed 1982 or 1986). Treat them the way the published Dallas sheet is treated: a mid-century base with a later purple overprint, until someone reads the collar of the GeoTIFF we actually download. I have not read the White Rock Lake 1958 collar.

These sheets support streets, rails, and drainage at 1:24,000. They do not support building footprints. The 12.2 m stated uncertainty on the published Dallas sheet is the right order of caution for the series. I did not measure a new RMS.

API used: `https://tnmaccess.nationalmap.gov/api/v1/products` with `datasets=Historical Topographic Maps`. A HEAD without a browser user agent returned 403; a GET with a browser user agent returned the catalog.

### 2. Older USGS sheets that cover more than one 7.5′ cell

Same public-domain GeoTIFF path. Confirmed HTTP 200 this session for the 1891 and 1931 files.

| Sheet | Scale | Neatline from the catalog | Direct file | Bytes |
| --- | --- | --- | --- | ---: |
| Dallas, 1891 (an 1893 edition is also in the local catalog) | 1:125,000 | `[-97.0, 32.5, -96.5, 33.0]` | [TX_Dallas_123904_1891_125000_geo.tif](https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/GeoTIFF/TX/TX_Dallas_123904_1891_125000_geo.tif) | 5,958,039 |
| Carrollton, 1931 | 1:62,500 | `[-97.0, 32.75, -96.75, 33.0]` | [TX_Carrollton_105510_1931_62500_geo.tif](https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/GeoTIFF/TX/TX_Carrollton_105510_1931_62500_geo.tif) | 3,483,333 |
| Dallas, 1954 and 1958 | 1:250,000 | `[-98.0, 32.0, -96.0, 33.0]` | filenames `TX_Dallas_109081_1954_250000_geo.tif` and `TX_Dallas_109080_1958_250000_geo.tif` under the same `HistoricalTopo/GeoTIFF/TX/` prefix | about 18–19 MB in the local catalog |

The 1891 sheet is the regional nineteenth-century map: half a degree on a side, Dallas County and the counties against its north and west edges. The 1931 Carrollton 15′ sheet covers the north half of the Dallas 7.5′ cell and continues north to 33.0° and west to 97.0°. It stops at 32.75°N, so Oak Cliff is outside it. The 1:250,000 sheets are a later regional context layer, contemporary with the 7.5′ series, and they carry the same photorevision problem if the collar says so. I have not opened those collars.

### 3. SMU 1945 USDA survey, the other fifteen geographic frames

Catalog and rights: [SMU set `agr`](https://digitalcollections.smu.edu/digital/collection/agr), harvested into `data/manifests/smu_1945_usda_aerials.json`. IIIF pattern `https://digitalcollections.smu.edu/digital/iiif/agr/{id}/info.json`. This session, `info.json` returned HTTP 200 for items 0, 15, and 29, at about 3000×2900 px. That is a web derivative. It is the same class of file as the downtown JPEG already warped, which was good enough for a 5.72 m affine RMS downtown and is still not an orthophoto.

The place-name list in section 1 is the reason this set is the photographic city layer we can name today. Ground area of the sixteen frames is unknown until each frame is controlled. Overlap is unknown. Downloading them does not by itself publish a coverage polygon.

### 4. SMU 1930 Fairchild survey, the Greater Dallas grid

Collection guide, fetched this session from [smu.edu](https://www.smu.edu/libraries/locations/special-collections/digital/dmp): “The 93 images in the Dallas Historic Aerial Photographs, 1930 Fairchild Survey digital collection represent a complete set of aerial images commissioned by the City of Dallas,” taken by Sherman Mills Fairchild in October 1930 out of Love Field. The same page says each image exists as a labeled and an unlabeled version, that Foscue holds all but eight of the 93 plus a photograph of the master grid, and that the City of Dallas Municipal Archives holds later copy negatives, not the original negatives.

I could not reconcile “93 images” with a grid count. Collection search, the CONTENTdm API, and OAI Identify all returned HTTP 403 from this machine. IIIF for a known id works: item 167 is 2800×2189, and item 52 (University Park, grid 048, labeled) is 2800×2296. A public browse listing indexed the same day starts at grid 001, Grauwyler Road–Brittain Road, and continues through Irving, the West Fork, and the future site of Mountain Creek Lake at least to grid 010. Item records also show grid 048 (University Park) and grid 051 (the unpublished downtown sheet on disk). The sheet index therefore runs from the Irving side of the county through north Dallas at least into the 50s. I do not have a list of every contentdm id, and I do not have a ground box for any frame except the published grid 052.

Print scale on the item records checked: 1 inch = 400 feet. That scale belongs to the original print. The free IIIF file is a 2800 px derivative. High-resolution TIFFs: degolyer@smu.edu, fee, same rights sentence as the published frame.

Dallas Public Library’s [Fairchild Aerial Survey Collection, PA83-32](https://dallaslibrary.recollectcms.com/nodes/view/15873) is a different set: oblique and bird’s-eye views, dates scattered from 1924 to 1931, a handful of downtown and White Rock frames. It is not the 93-sheet vertical grid.

Two other SMU set names are in `data/manifests/smu_oai_sets.json` and were not counted this session, because OAI is 403: `wrl` (White Rock Lake Aerial Photographs, 1927 Fairchild Survey) and `apnd` (Aerial Photos of the Northern Part of Dallas, Texas). They are district collections, not substitutes for the 1930 grid.

### 5. TxGIO image services that already intersect Dallas

The public mosaic folder list at `https://imagery.geographic.texas.gov/server/rest/services/Historic_Imagery` has 31 county services (Austin 1940 downtown, plus Brazoria, Chambers, Galveston, Jefferson, Matagorda, and other coastal or south-Texas counties). No service in that folder is named Dallas.

Two statewide services do answer at Dallas. A footprint count (`returnCountOnly`) at eight points — the four corners of the published city box, downtown `(-96.80, 32.78)`, Oak Cliff, White Rock Lake, and Addison — returned 8 or 9 intersecting records on both services. That is evidence those points fall on a mosaic tile. It is not a county coverage polygon, and I did not download a tile.

| Service | Stated pixel size | Copyright string on the service | What it is |
| --- | ---: | --- | --- |
| [NHAP/NHAP81_CIR_75cm](https://imagery.geographic.texas.gov/server/rest/services/NHAP/NHAP81_CIR_75cm/ImageServer) | 0.75 m | “Texas Geographic Information Office, USGS, NHAP” | National High Altitude Photography, USGS-coordinated, nominal 1981, color-infrared ortho mosaic. Federal photography. |
| [TOP/TOP96_BW_CIR_1m](https://imagery.geographic.texas.gov/server/rest/services/TOP/TOP96_BW_CIR_1m/ImageServer) | 1 m | “TxGIO” | Texas Orthoimagery Program, 1996, described on the service as DIR / Texas GIS Planning Council. |

Export limit on both: 15000×4100 px per request, so a city crop is several requests, not one file. NHAP is the earliest orthorectified photography I could confirm over the city box. It is twenty-three years after the 1958 quad and fifty-one years after Fairchild. TOP 1996 is a control layer, not a stand-in for 1930 or 1945.

NAIP services on the same host run 2004, 2010, 2012, 2014, 2016, 2018, 2020, and 2022. They are contemporary photography.

### 6. TxGIO Historical Imagery Archive (frame orders)

Guide: [Historical Imagery Archive](https://gio.texas.gov/research-distribution-center/historical-imagery-archive.html). The office describes more than a million frames back to the 1920s, public domain, with fees charged for research and reproduction: $15–$60 to search, $10 per scanned frame, $20 if they also georeference it to WGS84, $7 for a digital delivery up to 10 GB, turnaround 3–10 business days, no rush. Order through the DataHub, [data.geographic.texas.gov](https://data.geographic.texas.gov/).

Holding agencies named on that page, with the date ranges they publish: USGS single frames from the early 1930s to the late 2000s (scales they state as 1:3,000–1:125,000), Army Map Service high-altitude prints late 1940s to mid-1950s at about 1:60,000, USDA/ASCS with county line indexes (they state USDA film from 1955 forward, plus NHAP 1980–1989 and NAPP 1987–2003), TxDOT urban blocks from 1956 with most cities first flown in the late 1970s and early 1980s, and a small USAF set from the mid-1950s to the late 1960s. I did not run a DataHub search that returned a Dallas County frame list, so I am not claiming a year-by-year inventory.

### 7. USGS EROS Aerial Photo Single Frames

Catalog page: [USGS EROS single frames](https://www.usgs.gov/centers/eros/science/usgs-eros-archive-aerial-photography-aerial-photo-single-frames). Search and download: [EarthExplorer](https://earthexplorer.usgs.gov/), dataset “Aerial Photo Single Frames,” 1937–2014. USGS states that medium-resolution (400 dpi) and existing high-resolution (1000 dpi) scans download at no cost, that the frames are not georeferenced, and that the footprint coordinates come from mosaics and flight-line maps and have to be checked against the preview. On-demand film scans are a separate order and are unavailable when the film has been transferred to NARA.

I did not log into EarthExplorer and I do not have a Dallas County frame count, project code, or scale. TxGIO’s guide points at this same EROS archive as the federal copy of the USGS frames they also hold. Search EarthExplorer before paying TxGIO to scan a frame.

### 8. Texas GLO 1930s catalog

[GLO 1930s aerial page](https://www.glo.texas.gov/land/gis-maps-and-data/aerial-imagery-3d-elevation-lidar-catalog/aerial-imagery-lidar-data-1930s), fetched this session. The page lists 1938 Jefferson County, McFaddin National Wildlife Refuge, and Halls Lake, and it tells the reader to email Geospatial@glo.texas.gov with a flight date and tile list for high-resolution copies. The page text contains no Dallas entry. The parent [GLO aerial catalog](https://www.glo.texas.gov/land/gis-maps-and-data/aerials) steps through later decades by coastal county (Brazoria, Harris, Matagorda, and others). TxGIO’s own description of GLO film in its archive is early 1970s to the 1980s and mostly coast, neighboring towns, and west-Texas mineral sites. The GLO is not a path to 1930s Dallas photography.

### 9. Wikimedia Commons and Archive.org

Commons categories that exist: [Orthophotos of Dallas County, Texas](https://commons.wikimedia.org/wiki/Category:Orthophotos_of_Dallas_County,_Texas) (the category page says 162 files; the files it lists first are 2018 quarter-quad TIFFs with `20181120` in the name) and [Aerial photographs of Dallas County, Texas](https://commons.wikimedia.org/wiki/Category:Aerial_photographs_of_Dallas_County,_Texas) (obliques, Documerica expressway views, airport views). I did not date all 162 orthophoto files. Nothing retrieved from those categories is a 1930–1958 georeferenced mosaic.

NARA “Airscapes” on Commons includes a December 1939 vertical of San Antonio. I did not find a Dallas frame in that series from the pages read this session.

Archive.org advanced search for Dallas plus aerial, Fairchild, or quadrangle returned five unrelated hits (a Missouri Dallas County quad, a postcard, a biography). The 1924 Soil Survey of Dallas County is on Archive.org as `usda-soil-survey-of-dallas-county-texas-1924` ([PDF](https://ia801604.us.archive.org/8/items/usda-soil-survey-of-dallas-county-texas-1924/usda-soil-survey-of-dallas-county-texas-1924_text.pdf)). It is a county soil map in a government PDF. It is not georeferenced here, and it is not aerial photography. The 1980 soil survey is a separate item, [dallasTX1980](https://archive.org/details/dallasTX1980).

Library of Congress Sanborn URLs checked this session (`/item/sanborn08492_004/` and the Sanborn collection search) returned HTTP 403, the same block recorded in `data/raw/recon/phase1_acquisition_summary.json`. A guessed Allmaps annotations URL returned 404. I did not recover an Allmaps catalog.

## 3. What can move this session, and what waits

**Can move this session, because the bytes are already local or the URL returned HTTP 200:**

- Crop and publish the adjacent 7.5′ GeoTIFFs (Oak Cliff, White Rock Lake, Irving, Addison), plus the 1891 1:125,000 sheet and the 1931 Carrollton 15′ sheet if a regional or north-city topo is wanted. Assign each sheet its own coverage polygon equal to the neatline actually drawn, and keep the photorevision in the source note.
- Control grid 051 from `dmp051b` the same way grid 052 was controlled. The JPEG is already in `data/raw/smu_1930/`. No new RMS exists until that control is run.
- Download the other 1945 IIIF derivatives. Item ids 0–31 are in the manifest. Expect about 3000 px on the long side, unlabeled frames for geometry and labeled frames for place names. Georeferencing is new work.
- Export NHAP 1981 tiles over the city box from the ImageServer if a photographic ortho is needed before any historical frame is controlled. Carry the service copyright string with the crop. This is a 1981 epoch, not a backfill of 1930 or 1945.

**Waits on a person, an account, or a vendor turnaround:**

- The rest of the 1930 Fairchild grid. IIIF works only for ids we already know (154, 155, 167, 168, and 52/40 from public item pages). Search, API, and OAI are 403, so a bulk id list is not available from this machine. Master scans are an email to degolyer@smu.edu and a fee. SMU’s guide is the authority for the “93 images” and the eight missing prints; I have not seen the master grid image.
- TxGIO frame-archive orders: quote in a couple of days, files in 3–10 business days, paid by the frame.
- EROS: free once an EarthExplorer login exists, and only after someone looks at previews. I have no scene list. On-demand unscanned film is slower than the free 400 dpi product and may have moved to NARA.
- LOC Sanborn tiles remain blocked from this machine. UT Austin GeoData is still the path that actually delivered the twelve downtown plates. The earlier sweep counted 30 Sanborn Dallas records at UT; the plates beyond the twelve we published stay at block scale inside the volumes already sampled. They widen the street layer downtown. They do not cover Oak Cliff or north Dallas.

## 4. Recommended period set

Four resolutions, each tied to a source that can actually be cited. Years are the survey years on the source, and a photorevised topo must say so in the label.

**Regional — county and the 30′ sheet.**  
1891 USGS Dallas 1:125,000, neatline `[-97.0, 32.5, -96.5, 33.0]`. One public-domain GeoTIFF, about 6 MB. Use it for the pre-urban county: rails, the Trinity, the town footprint. A 1954 or 1958 1:250,000 Dallas sheet can sit beside it as the mid-century regional sheet. The 1924 soil survey PDF is a second regional document if someone georeferences the soil map; it is not imagery.

**City — the 7.5′ block, topographic, then one ortho.**  
Keep the published 1958 Dallas crop. Add the four edge quads (Oak Cliff 1958, White Rock Lake 1958, Irving 1959, Addison 1959) so the map reaches south of the river, east across White Rock, west through Irving, and north through Addison. State the 1981 photorevision wherever the collar has it. The 1931 Carrollton 1:62,500 sheet is the 1930s north-and-west city map; its south edge is 32.75°N. For a photograph that is already orthorectified at city scale, use NHAP 1981 at 0.75 m, labeled 1981, and keep it off the 1958 epoch.

**District — one aerial frame, a few square kilometers, unrectified.**  
1930 Fairchild at the print scale of 1:4,800, starting with grid 051 (on disk) and grid 052 (published, 3.62 km²). The 1945 USDA pairs are the same kind of object with wider place-name coverage: Love Field, Oak Cliff, White Rock, Pleasant Grove, Irving, Hutchins, Mountain Creek. Publish a frame only after it has GCPs, an RMS, and a coverage polygon. Absence outside that polygon stays unobserved.

**Street — Sanborn plates.**  
1892, 1905, and 1921 plates already in the bundle, stated uncertainty 2.5 m on the native sheets and the measured 4.67 m RMS on the re-georeferenced 1921 sheet 7. Further Sanborn work, including the 1899 edition noted in the coverage report, stays inside the fire-insurance volumes. Aerial derivatives at 2800 px do not replace a Sanborn footprint.

A practical stack for the explorer, once the downloads exist: 1891 regional topo, 1931 Carrollton for the north side, 1930 and 1945 frames where they have been controlled, 1958-class 7.5′ sheets for the city, NHAP 1981 as the first citywide ortho. Default year can stay 1958. Each added sheet needs its own coverage polygon. The downtown research core does not have to grow just because the city box does.

## 5. Limits

- No new RMS, GCP count, or footprint count was measured this session. Figures in section 1 are from the published dataset and the two processed-raster manifests, or from pixel sizes and file bounds read off disk.
- “93 images” is SMU’s sentence. I could not list the digital objects. Grids I can point at are 001–010 (browse index), 048, 051, and 052.
- The 1945 “16 photographs” figure is the sentence inside each SMU item description in the local catalog, matched by 32 rows of labeled and unlabeled pairs. It is not a measured union of footprints.
- Degree-span km² figures are a mid-latitude conversion of a latitude/longitude box. The 125.72 km² figure for 1958 is the manifest’s valid-pixel area of the published crop.
- Adjacent 7.5′ sheets are maps. Several of them mix a late-1950s survey with a 1981 photorevision. Publishing the purple overprint as if it were 1958 would be a false epoch.
- Fairchild and USDA JPEGs from IIIF are unrectified, reduced derivatives. Roof displacement on the published 1930 frame is already described in the source register as about 5–15 m and was not remeasured here.
- TxGIO footprint counts show that NHAP 1981 and TOP 1996 tiles intersect the sample points. They do not prove a gap-free county mosaic. I did not export a pixel.
- EROS almost certainly holds Dallas County frames between 1937 and 2014. “Almost certainly” is not an inventory. There is no project code, frame count, or scale in this note.
- The GLO’s online 1930s list is a coastal list. Commons and Archive.org, as read this session, did not yield a historical georeferenced Dallas mosaic.
- LOC and the SMU collection search remain HTTP 403 from this environment. IIIF for a known SMU id, the National Map S3 GeoTIFFs, and the TxGIO image services answered HTTP 200.
