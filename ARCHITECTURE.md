# Architecture — Ghost Earth

Ghost Earth is a spatiotemporal historical GIS platform built around one rule: every map overlay, building footprint, business occupancy, and narrative claim must point back to a real archival record, carry explicit uncertainty, and never disguise missing coverage as empty ground.

The initial release covers **Dallas, Texas** (*Dallas — The City Beneath the City*, 1892–Present), focused on the historic Main–Elm–Commerce downtown core, West End, Dealey Plaza, Union Station, and the old Trinity River channel. The domain model and engines are city-agnostic so additional cities can ship as standalone dataset bundles under `public/datasets/`.

## Monorepo Layout

```text
ghost_world/
├── apps/
│   └── explorer/               # React 19 + Vite 6 + MapLibre GL JS 5 web explorer
│       └── src/
│           ├── app/            # Root application shell (App.tsx)
│           ├── features/       # Domain-sliced features (map, timeline, comparison, reconstruction, investigation, evidence, search, photos, morphology)
│           ├── components/     # Shared archival badges & citation chips
│           ├── design-system/  # UI primitives
│           ├── state/          # Zustand explorer store + URL sync
│           └── styles/         # CSS custom properties & typography tokens
├── packages/
│   ├── domain/                 # Core TypeScript types, enums, and WGS84 ring helpers
│   ├── data-schema/            # Zod schemas + referential/geometric validateDataset()
│   ├── spatial-engine/         # Local metric geometry, X-Ray, change detection, morphology, addresses
│   ├── temporal-engine/        # Observation-year resolution, lifespan state, site succession
│   └── evidence-engine/        # Dossiers, Evidence Lens pixel crops, lineage graph, Ask the Past
├── pipelines/
│   ├── adapters/               # Archival API reconnaissance & metadata fetchers (Python)
│   ├── acquisition/            # Curated primary raster & photograph downloaders (SHA-256 logged)
│   ├── georeferencing/         # Raster reprojection, GCP residual measurement, WebP overlay export
│   ├── extraction/             # Footprint extraction & alignment helpers
│   └── publishing/             # Validated GhostEarthDataset JSON builder
├── scripts/
│   └── validate-dataset.ts     # CLI runner for validateDataset() (`npm run validate:data`)
├── vercel.json                 # Static SPA deployment & immutable imagery cache headers
├── data/
│   ├── manifests/              # Institutional catalogs and SHA-256 source acquisition logs
│   ├── raw/                    # Unmodified primary rasters, OSM baselines, archival JSON/HTML
│   ├── control-points/         # Ground control points (GCPs) and EPSG:32614 residual reports
│   ├── observations/           # Intermediate digitized observations
│   └── validated/              # Validated build outputs prior to public copy
├── public/
│   ├── datasets/               # Published runtime bundles (e.g. dallas-core.json)
│   └── imagery/
│       ├── maps/               # Georeferenced historical map & aerial WebP overlays
│       └── photos/             # Local archival photographs with rights metadata
├── research/
│   ├── methodology/            # Georeferencing protocol and Sanborn reading guide
│   ├── source-register/        # Complete institutional source inventory
│   ├── coverage/               # Per-epoch coverage & gap analysis
│   └── findings/               # Documented Dallas urban transformations
└── tests/
    ├── unit/                   # Vitest unit tests for all five TypeScript packages
    ├── geospatial/             # Disk-backed dataset, geometry, crop-box, and imagery integrity checks
    ├── integration/            # Cross-package engine integration tests
    └── e2e/                    # Playwright browser tests with WebM video & viewport screenshots
```

## Runtime Data Flow

I kept the runtime completely static and deterministic. There is no database server and no live generative query call in the exploration loop:

1. **Offline Archival Pipeline (`pipelines/` + `data/`)**
   - Python scripts (`uv` / `.venv`, Python 3.11+, `httpx`, `rasterio`, `pyproj`, `shapely`, `numpy`, `scipy`, `pillow`, `pydantic`) download primary Sanborn GeoTIFFs, SMU aerials, USGS topographic quadrangles, archival photographs, and OpenStreetMap contemporary baselines.
   - Georeferencing scripts reproject rasters to WGS84 (`EPSG:4326`), measure control-point residuals in projected UTM Zone 14N (`EPSG:32614`), export WebP overlays into `public/imagery/maps/`, and record exact bounding boxes and pixel dimensions.
   - The publishing script compiles `public/datasets/dallas-core.json`, computing exact pixel crop rectangles (`evidenceRegion`) by inverting each map sheet's geotransform for building locations.
2. **Schema & Referential Gate (`@ghost-earth/data-schema`)**
   - `scripts/validate-dataset.ts` (`npm run validate:data`) and `tests/geospatial/dataset-integrity.test.ts` parse the published JSON through `GhostEarthDatasetSchema` and enforce referential integrity: every published place, structure, claim, observation, and edge must cite valid `sources`; every polygon ring must be closed with non-zero area inside the city bounding box; every `evidenceRegion` crop box must stay inside its sheet's `[0..imageWidthPx, 0..imageHeightPx]`; and zero `reviewStatus: "rejected"` entities may appear in a published dataset.
3. **Client-Side Analytical Engines (`packages/*`)**
   - The browser loads `public/datasets/dallas-core.json` once into Zustand state (`apps/explorer/src/state/explorerStore.ts`).
   - All spatiotemporal queries run locally against that validated bundle via pure TypeScript functions in `@ghost-earth/spatial-engine`, `@ghost-earth/temporal-engine`, and `@ghost-earth/evidence-engine`.

## Package Architecture

### `@ghost-earth/domain` (`packages/domain/src/index.ts`)
Defines the canonical spatiotemporal schema with zero external dependencies:
- **Spatial primitives**: `LonLat` (`[lon, lat]` WGS84), `BBox` (`[minLon, minLat, maxLon, maxLat]`), GeoJSON `Point`, `LineString`, `Polygon`, and `MultiPolygon`, plus runtime guards `isValidWgs84LonLat()` and `isClosedLinearRing()`.
- **Epistemic metadata**: `ConfidenceProfile` splits certainty into four independent labeled axes (`sourceReliability`, `spatialPrecision`, `temporalPrecision`, `interpretiveCertainty`) rather than collapsing them into an opaque percentage. `TemporalBounds` separates historical valid time (`earliestKnown`, `latestKnown`, construction/demolition bounds) from `recordTime` (ISO 8601 transaction timestamp). `ReviewStatus` tracks `pending | reviewed | corroborated | conflicted | rejected`.
- **Entities & provenance**: `CityModule`, `SourceRecord`, `EpochDefinition`, `HistoricalMapSheet` (with `GeorefMetadata` and `GeorefControlPoint[]`), `Place`, `Structure` (with `StructureFootprintObservation[]` and mandatory `heightDerivationNote`), `Organization`, `Occupancy`, `Observation` (with `EvidenceRef` and optional `PixelCropBox`), `HistoricalEvent`, `HistoricalClaim` (with `EvidenceRegion`), `GraphEdge` (9 typed historical relations), `ArchivalPhotograph`, `HistoricalInfrastructure`, and `CoveragePolygon`.

### `@ghost-earth/data-schema` (`packages/data-schema/src/index.ts`)
Mirrors every domain interface with Zod schemas and implements `validateDataset(raw, options)`. Beyond type parsing, `validateDataset()` verifies:
- Unique IDs across all 14 collections
- Non-empty, non-dangling `sourceIds`, `epochId`, `mapSheetId`, `placeId`, `structureId`, `organizationId`, and graph endpoints
- Closed, non-degenerate polygon rings contained in `city.bbox`
- Temporal monotonicity (`earliestKnown <= latestKnown`, construction bounds before demolition bounds)
- Pixel crop containment against referenced `HistoricalMapSheet` dimensions
- Absence of `rejected` records in published bundles unless `allowRejectedInPublished: true` is passed
- Computed `DatasetValidationMetrics` summary counts

### `@ghost-earth/spatial-engine` (`packages/spatial-engine/src/`)
Pure TypeScript geometric and analytical operations:
- `geometry.ts`: Local tangent-plane metric projection (`projectToLocalMeters` / `unprojectFromLocalMeters`) using WGS84 meridional and prime-vertical degree scaling around the city centroid; Haversine `distanceMeters`; ray-casting `pointInPolygon` (hole-aware); `distancePointToPolygonMeters`; `polygonAreaM2` (Shoelace); area-weighted `polygonCentroid`; and exact concave/hole-aware `computePolygonIntersectionAreaM2` and `computePolygonIoU` via ear-clipping triangulation + Sutherland–Hodgman triangle clipping.
- `xray.ts`: `runSpatialXRay(dataset, point, radiusMeters)` queries every epoch at a clicked WGS84 coordinate, honoring each observation's `positionalUncertaintyMeters` and reporting explicit `coverageGaps` for epochs lacking mapped coverage at that location.
- `change-detection.ts`: `detectUrbanChange(dataset, fromYear, toYear, options)` aligns footprints across two epochs by canonical `structureId`, then spatial IoU + centroid distance (never matching across explicit `REPLACED_BY`/`PRECEDED_BY` succession edges or documented demolitions). Any unmatched footprint outside the comparison epoch's `CoveragePolygon` mask is classified as `unobserved` rather than `demolished` or `constructed`.
- `morphology.ts`: `computeUrbanMorphology(dataset, year)` computes footprint count, total/mean/median/quartile areas, 5 area-size histogram buckets, land-use shares, coverage-controlled persistence vs the earliest baseline epoch, and explicit denominator area (`CoveragePolygon` sum or noted bbox fallback).
- `address.ts`: `resolveHistoricalAddress(dataset, query)` normalizes abbreviations, expands documented `city.streetRenameNotes`, and scores modern addresses, historical addresses, Sanborn block numbers, intersections, place names, directory occupancy strings, and corridor fallbacks with explicit certainty labels.

### `@ghost-earth/temporal-engine` (`packages/temporal-engine/src/index.ts`)
- `resolveObservationForYear(epochs, selectedYear)`: Always keeps `selectedYear` distinct from `observationYear` (breaking equidistant ties conservatively toward the earlier epoch) and produces a `disclosureText` explaining when the map shows the nearest available observation rather than an exact year.
- `evaluateStructureTemporalState(structure, year)` / `isStructureActiveInYear()`: Evaluates direct footprint observations, exact vs approximate construction/demolition bounds, and uncertainty windows into five states: `documented_present`, `inferred_present`, `before_construction`, `after_demolition`, `uncertain`.
- `buildLocationSuccession(dataset, placeId)`: Builds the vertical stratigraphic sequence for a site (structures, events, contemporary state) and inserts explicit `undocumented_gap` records whenever intermediate periods lack evidence.
- `getNextObservationYear()` / `getAdjacentEpoch()`: Steps timeline playback strictly across verified observation epochs.

### `@ghost-earth/evidence-engine` (`packages/evidence-engine/src/index.ts`)
- `getEntityDossier(dataset, entityId)`: Aggregates a place, structure, organization, or infrastructure entity with its linked structures, occupancies, events, source-backed claims, pixel evidence regions, photographs, graph neighbors, and location succession chain.
- `getEvidenceLensTarget(dataset, claimId)`: Resolves a claim to its originating `HistoricalMapSheet`, primary `SourceRecord`, pixel crop box `{ x, y, width, height }`, normalized coordinates `[0..1]`, and textual disclosure when a claim is directory/document-based without a map crop.
- `buildLineageGraph(dataset, centerEntityId, depth)`: Traverses `GraphEdge`s around a center node to produce a hop-labeled subgraph for the interactive SVG viewer.
- `askThePast(dataset, question, context)`: Deterministic, source-grounded natural-language query engine. Parses spatial, temporal, entity, succession, occupancy, infrastructure, and change intents; retrieves matching records strictly from `dataset`; synthesizes cited paragraphs with `[sourceId]` markers; and emits explicit `uncertaintyNotes` and gap disclosures when evidence is absent.

## Explorer Frontend (`apps/explorer/`)

Built with React 19, TypeScript (strict mode), Vite 6 (`publicDir` pointed at root `public/`), MapLibre GL JS 5, and Zustand 5:
- **Application Shell (`src/app/App.tsx`) & State (`src/state/explorerStore.ts`)**: Single store managing loaded dataset, active spatial mode (`archive`, `split`, `ghost`, `reconstruction`, `change`), `selectedYear`, `comparisonYear`, `splitPosition`, active map sheets, layer toggles, selected entities, X-Ray coordinate/radius, Evidence Lens target claim, and URL query-parameter sync (`?city=dallas&year=...&place=...&mode=...`).
- **Spatial Canvas & Modes (`src/features/map/`, `comparison/`, `reconstruction/`, `timeline/`)**:
  - Full-bleed MapLibre canvas with dark architectural basemap and an offline-safe local vector/grid fallback so tests and offline sessions still render cleanly.
  - Five spatial modes: Archive (georeferenced overlays + opacity), Time Split (synchronized dual-view draggable divider), Ghost Structures (status-coded footprints with pattern/stroke distinctions), Reconstruction (3D `fill-extrusion` massing with explicit schematic height disclosure banner), and Urban Change (coverage-masked epoch comparison).
  - Bottom `TimelineDock` with observation ticks, playback across genuine epochs, and Selected Year vs Available Observation Year disclosure.
- **Investigation Host (`src/features/investigation/`, `evidence/`, `search/`, `photos/`, `morphology/`)**:
  - Single `RightPanelHost` managing the slide-over investigative drawer (`PlaceDossierPanel`, `SpatialXRayPanel`, `AskThePastPanel`, `PlaceBrowserPanel`, `SpatialLineageGraph`, `UrbanMorphologyPanel`), `EvidenceLensModal` (zoomed pixel crop + full-sheet context toggle with brass reticle), and `PhotoLightbox`.

## Verification & Quality Gates

Every release candidate runs through six commands defined in root `package.json`:
1. `npm run validate:data` — Zod schema + referential & geometric integrity check on `public/datasets/dallas-core.json`
2. `npm run typecheck` — Composite TypeScript project build across all 5 packages + explorer app typecheck
3. `npm run lint` — ESLint 9 flat config with `typescript-eslint` and `react-hooks` rules across `packages`, `apps/explorer/src`, and `tests`
4. `npm test` — Vitest unit (`tests/unit/`), geospatial integrity (`tests/geospatial/`), and integration (`tests/integration/`) suites
5. `npm run build` — Production Vite bundle for `apps/explorer`
6. `npm run test:e2e` — Playwright Chromium end-to-end suite against `vite preview`, recording WebM video and capturing desktop (`1440x900`, `1280x800`) and mobile (`390x844`) screenshots for visual inspection
