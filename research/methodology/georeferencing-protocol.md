# Georeferencing Protocol — Ghost Earth (Dallas)

This protocol documents how Ghost Earth transforms historical raster maps and aerial scans into aligned WGS84 overlays, measures positional accuracy in metric units, and records registration uncertainty so downstream tools (Evidence Lens, Spatial X-Ray, and Urban Change Detection) stay honest about spatial error.

## 1. Coordinate Reference Systems

I strictly separate storage CRS from metric measurement CRS:

- **Published & Runtime Storage CRS**: `EPSG:4326` (WGS84 geographic coordinates ordered strictly `[longitude, latitude]`). Used for `HistoricalMapSheet.bounds`, `cornerCoordinates`, `coveragePolygon`, `GeorefControlPoint`, and all GeoJSON entity geometries in `public/datasets/dallas-core.json`.
- **Pipeline Metric Verification CRS**: `EPSG:32614` (WGS84 / UTM Zone 14N, meters). All ground control point (GCP) transforms, control-point RMS errors (`rmsErrorMeters`), maximum residuals (`maxResidualMeters`), and independent checkpoint residuals are computed in `EPSG:32614` via `pyproj` / `rasterio`—never in unprojected degrees or distorted Web Mercator (`EPSG:3857`) meters.
- **Browser Metric Approximation**: Client-side engines (`packages/spatial-engine/src/geometry.ts`) project WGS84 points into local tangent-plane meters around `dataset.city.centroid` (`[-96.8015, 32.7805]`) using standard WGS84 meridional and prime-vertical degree scaling. Over the ~4 km downtown Dallas study box, local tangent meters match UTM Zone 14N within < 0.05%.

## 2. Reference Ground Control Baseline

Contemporary street intersections provide the geometric reference frame for historical registration:
- Source file: `data/raw/osm/dallas_intersections.json` (extracted from OpenStreetMap downtown Dallas road network).
- Why intersections instead of modern building corners: Downtown Dallas lot lines and facades shifted through widening, parcel consolidation, and urban renewal, whereas core street right-of-way centerlines (Main, Elm, Commerce, Pacific, Houston, Lamar, Griffin, Akard, Ervay, St. Paul, Harwood) have remained anchored across the 1892–present span.
- Where a street was later widened, closed, or realigned (for example, Pacific Avenue rail-to-street conversion or the Dealey Plaza triple underpass approaches), I avoid using that corner as a primary GCP or document the discrepancy in control-point notes.

## 3. Raster Source Classes & Registration Workflows

### Class A — Pre-Georeferenced Sanborn GeoTIFFs (1892, 1905, 1921)
- **Origin**: University of Texas Libraries GeoData Portal (`utlmaps:*` Cloud-Optimized GeoTIFFs downloaded to `data/raw/sanborn_geotiffs/`).
- **Processing**:
  1. Inspect native CRS, affine geotransform, and nodata/collar mask with `rasterio`.
  2. Reproject cleanly to `EPSG:4326` (WGS84) with an alpha band masking black/white scan collars so overlapping sheets composite cleanly over the dark basemap.
  3. Export web-optimized WebP overlays to `public/imagery/maps/<sheet_id>.webp` (clamped to <= 2048 px width while preserving legible Sanborn street numbers and lot labels).
  4. Record exact `imageWidthPx`, `imageHeightPx`, `bounds: [minLon, minLat, maxLon, maxLat]`, `cornerCoordinates`, and tight `coveragePolygon` (excluding empty scan borders so coverage masks do not over-claim mapped ground).
  5. Independently verify alignment by measuring historical street intersections read from the raster against `data/raw/osm/dallas_intersections.json` in `EPSG:32614` (UTM 14N meters), storing GCPs and residuals under `data/control-points/`.

### Class B — Unrectified Historical Aerial Photographs (1930 Fairchild, 1945 USDA)
- **Origin**: SMU DeGolyer Library IIIF scans (`data/raw/smu_1930/dmp052b_downtown_unlabeled.jpg` with labeled landmark key `dmp052a_downtown_labeled.jpg`; `data/raw/smu_1945/agr_002_downtown_1945_unlabeled.jpg` with labeled key `agr_021_downtown_1945_labeled.jpg`).
- **Important Epistemic Distinction**: These are **unrectified historical aerial photographs warped via planar GCP transform**, NOT true photogrammetric orthophotos. Without camera calibration parameters and a 1930/1945 digital elevation model, tall downtown buildings (such as the 29-story Magnolia Building or Adolphus Hotel) exhibit outward radial relief displacement at their rooflines relative to street level.
- **Processing**:
  1. Identify >= 8 well-distributed street-level intersections across the full downtown frame (e.g., Houston & Elm, Houston & Commerce, Akard & Commerce, Akard & Elm, Ervay & Main, Harwood & Commerce, Lamar & Main, Griffin & Elm), picking street-surface centerlines rather than rooflines.
  2. Fit an affine or projective (`homography`) transformation in `EPSG:32614` (UTM 14N meters).
  3. Compute both control-point RMS error and leave-one-out (LOO) / independent checkpoint residuals in meters. Never rely solely on in-sample fitting error when evaluating a warp.
  4. Warp into an axis-aligned WGS84 WebP overlay (`public/imagery/maps/dallas_1930_fairchild.webp`, `public/imagery/maps/dallas_1945_usda.webp`), export GCPs and residuals to `data/control-points/`, and note the unrectified aerial limitation in `GeorefMetadata.notes`.

### Class C — Regional Topographic Reference (1958 USGS 1:24,000 Dallas Quad)
- **Origin**: USGS Historical Topographic Map Collection GeoTIFF (`data/raw/usgs_topo/TX_Dallas_122222_1958_24000_geo.tif`).
- **Processing**: Crop to the downtown Dallas study window, reproject to `EPSG:4326`, and export `public/imagery/maps/dallas_1958_usgs_24k.webp`.
- **Scale Guardrail**: At 1:24,000 (where 1 mm on the paper map equals 24 m on the ground), downtown Dallas is symbolized as a generalized urban tint plus major arterial/rail/levee lines. This sheet is strictly a regional infrastructure reference and is **never** used to digitize individual building footprints or claim demolitions.

## 4. Residual & Uncertainty Recording

Every `HistoricalMapSheet.georef` block records:
- `version`: Georeferencing pipeline version string (copied onto derived `Observation.georefVersion`).
- `method`: One of `affine | tps | polynomial_1 | polynomial_2 | projective | allmaps | manual_gcp | native_georeferenced`.
- `crs`: Metric verification CRS (e.g. `EPSG:32614`) or native CRS notes.
- `controlPoints`: Array of `{ id, pixelX, pixelY, lon, lat, label, residualMeters }`.
- `rmsErrorMeters`: Root-mean-square positional error across control/check points in meters:
  $$\text{RMS} = \sqrt{\frac{1}{n} \sum_{i=1}^{n} \left( (\Delta E_i)^2 + (\Delta N_i)^2 \right)}$$
- `maxResidualMeters`: Largest single-point residual in meters.
- `estimatedUncertaintyMeters`: Conservative combined positional uncertainty budget (georef RMS + digitization/scale tolerance), propagated into `Observation.positionalUncertaintyMeters` and `StructureFootprintObservation.positionalUncertaintyMeters` so Spatial X-Ray widens its search tolerance honestly where sheets are less precise.

## 5. Evidence Lens Inverse Pixel Mapping

To link claims directly to visual proof on a map sheet:
1. Take the target structure's WGS84 centroid (or bounding box) and map it through the inverse geotransform of the published WebP overlay (`bounds` -> `[0..imageWidthPx, 0..imageHeightPx]`).
2. Add a padded architectural context window around the structure so street names and adjacent lots remain readable inside the Evidence Lens crop.
3. Clamp `x`, `y`, `width`, `height` strictly within `[0..imageWidthPx]` and `[0..imageHeightPx]`, verified automatically by both `validateDataset()` (`CROP_OUT_OF_BOUNDS`) and `tests/geospatial/dataset-integrity.test.ts`.
