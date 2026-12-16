# AGENTS.md — Contributor & Agent Guide for Ghost Earth

This repository implements **Ghost Earth**, a spatiotemporal historical GIS platform whose first city module is **Dallas — The City Beneath the City** (1892–Present). Read this before editing code, data pipelines, or documentation.

## Repository Map

- `packages/domain/` — Canonical TypeScript types, enums, `ConfidenceProfile`, `TemporalBounds`, and WGS84 ring helpers (`@ghost-earth/domain`).
- `packages/data-schema/` — Zod schemas and `validateDataset()` referential/geometric validator (`@ghost-earth/data-schema`).
- `packages/spatial-engine/` — Local tangent-plane metric geometry, Spatial X-Ray, coverage-controlled change detection, urban morphology, and historical address resolution (`@ghost-earth/spatial-engine`).
- `packages/temporal-engine/` — Selected-year vs observation-year resolution, structure temporal state evaluation, stratigraphic succession, and epoch stepping (`@ghost-earth/temporal-engine`).
- `packages/evidence-engine/` — Entity dossiers, Evidence Lens pixel crops, lineage graph builder, and deterministic source-grounded `askThePast()` (`@ghost-earth/evidence-engine`).
- `apps/explorer/` — React 19 + Vite 6 + MapLibre GL JS 5 + Zustand 5 web explorer (`@ghost-earth/explorer`, organized under `src/{app,features,components,design-system,state,styles}` with root `public/` as `publicDir`).
- `pipelines/` — Python 3.11+ (`uv` / `.venv`) archival acquisition, raster georeferencing, extraction, and dataset publishing pipelines.
- `scripts/validate-dataset.ts` — CLI entrypoint for `npm run validate:data`.
- `data/` — Raw archival downloads (`raw/`), catalogs & SHA-256 logs (`manifests/`), GCP & UTM residual records (`control-points/`), intermediate `observations/`, and `validated/` outputs.
- `public/` — Static runtime assets served by Vite: `datasets/dallas-core.json`, `imagery/maps/*.webp`, and `imagery/photos/*`.
- `research/` — Georeferencing protocol, Sanborn reading guide, source register, coverage reports, and historical findings.
- `tests/` — Vitest suites (`unit/`, `geospatial/`, `integration/`) and Playwright E2E suite (`e2e/`).

## Non-Negotiable Scientific & Engineering Rules

1. **Never fabricate historical facts, counts, coordinates, RMS errors, or citations.** Every entity, claim, crop box, and doc statistic must trace to a real archival record or measured file on disk.
2. **Never silently conflate Selected Year with Available Observation Year.** Always route timeline observation lookup through `resolveObservationForYear()` and display the disclosure text when they differ.
3. **Never classify absence outside a coverage mask as demolition.** Change detection and persistence metrics must check epoch `CoveragePolygon`s and mark uncovered sites `unobserved`.
4. **Never collapse confidence into a single percentage.** Always render the four labeled dimensions of `ConfidenceProfile` (`sourceReliability`, `spatialPrecision`, `temporalPrecision`, `interpretiveCertainty`).
5. **Never leak `reviewStatus: "rejected"` records into published datasets.** `validateDataset()` rejects them by default.
6. **Keep WGS84 coordinate ordering strictly `[longitude, latitude]`.** All polygon rings must have at least 4 coordinates with identical first and last vertices and non-zero area.
7. **Always disclose height assumptions in 3D mode.** Every `Structure` must include a non-empty `heightDerivationNote`, and the 3D view must state that massing is schematic.
8. **Use direct, natural engineering prose in docs.** No buzzwords, no filler, no invented benchmarks.

## Standard Commands

### Node / TypeScript (Workspace Root)
- `npm run validate:data` — Validate `public/datasets/dallas-core.json` via `scripts/validate-dataset.ts`.
- `npm run typecheck` — Build TypeScript project references for all 5 packages and typecheck `apps/explorer`.
- `npm run lint` — Run ESLint across `packages`, `apps/explorer/src`, and `tests`.
- `npm test` — Run all Vitest suites (`tests/unit/`, `tests/geospatial/`, `tests/integration/`).
- `npm run build` — Typecheck and build the production bundle for `apps/explorer`.
- `npm run dev` — Start Vite dev server for `apps/explorer`.
- `npm run preview` — Serve the built `apps/explorer` bundle on port `4173`.
- `npm run test:e2e` — Run Playwright E2E verification (`tests/e2e/`) with WebM video recording enabled in `playwright.config.ts`.

### Python Pipelines
- Use `.venv/bin/python` (managed via `uv` and `pyproject.toml`, containing `rasterio`, `pyproj`, `shapely`, `numpy`, `scipy`, `pillow`, `httpx`, `pydantic`).
- Do not modify files inside `data/raw/` in place; write transformed rasters to `public/imagery/maps/`, GCP/residual metadata to `data/control-points/`, and validated bundles to `data/validated/` before publishing to `public/datasets/`.

## Testing & Review Expectations

- **Domain & engine changes (`packages/*`)**: Follow TDD—add or update unit tests in `tests/unit/` first, verify they fail, implement the minimal TypeScript fix, and confirm `npm test`, `npm run typecheck`, and `npm run lint` pass.
- **Dataset or raster changes (`pipelines/`, `public/datasets/`, `public/imagery/`)**: Re-run `npm run validate:data` and `tests/geospatial/dataset-integrity.test.ts`. Verify every `imageUrl` resolves to a real file under `public/` and every `evidenceRegion` crop box lands inside `[0..imageWidthPx, 0..imageHeightPx]`.
- **UI changes (`apps/explorer/src/`)**: Ensure offline-safe map rendering (no unhandled errors if remote tiles are unreachable), keyboard accessibility for drawers/modals/directory browsing, zero console/page errors, and visual verification at desktop (`1440x900`, `1280x800`) and mobile (`390x844`) viewports via `npm run test:e2e`.
