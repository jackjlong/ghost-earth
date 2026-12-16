# Ghost Earth — Build Log

Chronological engineering log for Ghost Earth (initial release: Dallas — The City Beneath the City).

## 2026-12-16 — Session Start & Environment Audit

- Audited local workspace at the Ghost Earth repo root (empty directory, not yet initialized as a git repo).
- Verified available local runtimes: Node `v24.11.1`, `npm`, `npx`, Python `3.9.6` / `3.11` / `3.12`, `uv`, `curl`, `jq`, `cwebp`, `cjpeg`, `git`, `gh`.
- Confirmed Playwright Chromium (`chromium-1259`, `chromium_headless_shell-1259`) and `ffmpeg` are already cached in `~/Library/Caches/ms-playwright/`.
- Confirmed sandbox blocks outbound HTTP by policy; keeping all file creation, processing, builds, and tests inside the sandbox and isolating only genuine archival retrieval and package installation commands.
- Next: Run Phase 1 archival reconnaissance against Library of Congress Sanborn APIs, Allmaps georeference annotations, SMU 1930 Fairchild aerials, Portal to Texas History, and OpenStreetMap downtown Dallas geometry.

## 2026-12-16 — Phase 1/2 Archival Discovery & 5-Agent Swarm Scale-Up

- Retrieved 9,930 OpenStreetMap elements for downtown Dallas (`32.773–32.789° N, -96.814–-96.788° W`), producing 378 surveyed street intersections (`data/raw/osm/dallas_intersections.json`) and 297 contemporary building footprints (`data/raw/osm/dallas_buildings_present.geojson`).
- Located 61 georeferenced Cloud-Optimized GeoTIFF Sanborn Fire Insurance Map sheets covering downtown Dallas via UT Austin Texas GeoData Portal (`1892`: 4 sheets, `1899`: 2 sheets, `1905`: 28 sheets, `1921`: 27 sheets).
- Acquired full-resolution SMU Foscue Map Collection 1930 Fairchild Aerial Survey rasters (`DMP052b` Downtown Unlabeled `2800x2277`, `DMP052a` Labeled with 86 indexed 1930 landmarks, `DMP051b` North Downtown Unlabeled `2800x2189`, `DMP051a` Labeled) and cataloged SMU 1945 USDA Aerial Survey (`agr`) + George W. Cook Dallas Historic Photograph Collection (`gcd`, 293 records) + 26 public-domain USGS Historical Topographic GeoTIFFs (`1891`, `1893`, `1958 1:24k`, `1995`).
- Note on LOC IIIF tiles: `www.loc.gov` JSON metadata returned 200, while `tile.loc.gov` returned 503 to scripted HTTP requests; switched to UT Austin Texas GeoData Portal COGs (digitized from the same public-domain Sanborn editions) rather than working around rate limits.
- Scaled Swarm to 5 non-overlapping parallel specialists (`domain-engine`, `archivist-georef`, `explorer-ui`, `investigation-ui`, `docs-qa`) while downloading 41 curated archival assets (`12` Sanborn GeoTIFFs, `2` SMU 1945 aerials, `1` USGS 1958 GeoTIFF, `26` archival photos).

## 2026-12-16 — Evening: GWD-1 dataset publish & launch docs

- Published `public/datasets/dallas-core.json` (1.9 MB, schema 1.0.0, `generatedAt` `2026-12-16T10:40:00Z`). `npm run validate:data` reports VALID with: 47 sources, 7 epochs (1892, 1905, 1921, 1930, 1945, 1958, 2026), 15 map sheets, 39 places, 170 structures (20 vanished, 135 surviving, 15 altered), 239 observations, 24 organizations, 32 occupancies, 19 events, 67 claims (67 with evidence crops), 63 graph edges, 23 photographs (all geolocated), 8 infrastructure features, 16 coverage polygons.
- Ran `pipelines/validation/audit_dataset.py`: **0 errors**, **4 warnings**. The warnings are infrastructure evidence crops whose centers sit far from a long centerline’s centroid — Trinity meander 276.46 m (1930 Fairchild), T&P Pacific Avenue tracks 167.35 m (1905 sheet 7), GC&SF Murphy spur 330.71 m (1905 sheet 106), H&TC corridor 241.11 m (1958 USGS). All 67 crops stay inside sheet pixel bounds; median crop-to-centroid offset is 0.35 m.
- Vitest: 61/61. `npm run typecheck` clean.
- Defaulted the CARTO dark reference basemap off (`shouldEnableOnlineTilesByDefault` → false). The local street drafting layer is the default; CARTO’s public `dark_nolabels` tiles currently stamp “API KEY REQUIRED.”
- Cleaned Wikimedia Commons attribution strings that carried duplicated “Unknown author” markup (`Unknown authorUnknown author` → `Unknown author`); the published rights line for `src-photo-wiki-adolphus-baker-1970s` is `Public domain — Attribution: Unknown author`.
- Filled launch documentation: `README.md`, `DATA_SOURCES.md`, `DATA_LICENSES.md`, `research/source-register/dallas-sources.md`, `research/coverage/dallas-coverage-report.md`, and `research/findings/dallas-transformations.md` (succession table rewritten from the 13 `REPLACED_BY` edges, including Oriental→Baker→Whitacre Tower, Praetorian→Forty Five Ten, Palace→Santander Tower, Medical Arts→Republic Center, Southland→Renaissance Tower).
- Called out schematic 3D reconstruction as a launch mode: every structure carries a `heightDerivationNote`, and the 3D view states that massing is not a measured model.
