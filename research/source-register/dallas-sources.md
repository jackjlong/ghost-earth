# Dallas source register

The canonical list of the 47 published sources, with institutions and rights, is [DATA_SOURCES.md](../../DATA_SOURCES.md) and [DATA_LICENSES.md](../../DATA_LICENSES.md). This note records how those sources entered the bundle and which sheets carry a measured residual.

## How the rasters got here

I used UT Austin Libraries GeoData Cloud-Optimized GeoTIFFs for the Sanborn plates. Those scans are the same public-domain Sanborn editions; Library of Congress IIIF tiles were not usable from this machine (`tile.loc.gov` returned 503 while `www.loc.gov` metadata returned 200), so I did not keep retrying them.

Published map sheets:

| Sheet | Year | Method | RMS (m) | Max residual (m) | Stated uncertainty (m) | Pixels |
| :--- | ---: | :--- | ---: | ---: | ---: | :--- |
| sanborn_1892_s07 | 1892 | native georeferencing | — | — | 2.5 | 1834×2048 |
| sanborn_1892_s16 | 1892 | native georeferencing | — | — | 2.5 | 1910×2035 |
| sanborn_1905_s04 | 1905 | native georeferencing | — | — | 2.5 | 1857×2047 |
| sanborn_1905_s07 | 1905 | native georeferencing | — | — | 2.5 | 1871×2047 |
| sanborn_1905_s106 | 1905 | native georeferencing | — | — | 2.5 | 2046×2027 |
| sanborn_1905_s107 | 1905 | native georeferencing | — | — | 2.5 | 1887×2048 |
| sanborn_1905_s108 | 1905 | native georeferencing | — | — | 2.5 | 1811×2048 |
| sanborn_1921_s1c | 1921 | native georeferencing | — | — | 4.5 | 2018×2048 |
| sanborn_1921_s02 | 1921 | native georeferencing | — | — | 2.5 | 1839×2048 |
| sanborn_1921_s07 | 1921 | affine, 10 OSM intersections | 4.67 | 7.01 | 6.67 | 1689×2023 |
| sanborn_1921_s08 | 1921 | native georeferencing | — | — | 2.5 | 1818×2048 |
| sanborn_1921_s11 | 1921 | native georeferencing | — | — | 2.5 | 1776×2048 |
| dallas_1930_fairchild | 1930 | affine, 21 OSM intersections | 5.39 | 9.90 | 6.76 | 2009×1216 |
| dallas_1945_usda | 1945 | affine, 12 OSM intersections | 5.72 | 9.60 | 9.81 | 2048×961 |
| dallas_1958_usgs_24k | 1958 | native georeferencing | — | — | 12.2 | 1800×1318 |

Sheet 7 of the 1921 Sanborn is the one I re-georeferenced. `data/control-points/processed_rasters_manifest.json` records an upstream UT GeoData shift of 83.66 m, 7 control points at 4.14 m RMS, 3 independent checkpoints at 6.67 m RMS, and a combined RMS of 4.67 m.

The 1930 Fairchild frame (`dmp052b`) and the 1945 USDA frame (`agr/2`) are affine warps of unrectified aerials. The control-point notes state that skyscraper roofs still show about 5–15 m of radial displacement. I do not treat them as orthophotos.

Photographs are 15 files from the SMU DeGolyer Library George W. Cook collection and 8 files from Wikimedia Commons, served from `public/imagery/photos/`. Each photograph in the dataset has a camera coordinate and a location-certainty label. Rights text is the institution's own sentence.

OpenStreetMap downtown buildings and intersections are the 2026 geometric baseline and the control network for the three warped sheets. The acquisition log counted 9,930 OSM elements in the box 32.773–32.789° N, 96.814–96.788° W, reduced to 378 intersections and 297 building footprints.
