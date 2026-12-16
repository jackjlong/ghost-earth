# Historical GIS & Epistemic Methodology — Ghost Earth

Historical maps are not ground truth. They are dated, selective, and geometrically imperfect observations produced for specific purposes—fire underwriting, aerial reconnaissance, topographic surveying, or municipal taxation. I designed Ghost Earth's methodology around making those limits visible in both the data model and the user interface rather than hiding them behind clean graphics.

## 1. Core Epistemic Rules

Every record in Ghost Earth obeys five hard rules enforced in `@ghost-earth/data-schema`, `@ghost-earth/spatial-engine`, and `@ghost-earth/temporal-engine`:

1. **No uncited published entities.** Every published `Place`, `Structure`, `Organization`, `Occupancy`, `HistoricalEvent`, `HistoricalClaim`, `GraphEdge`, `Observation`, `HistoricalMapSheet`, `ArchivalPhotograph`, `HistoricalInfrastructure`, and `CoveragePolygon` must reference at least one valid `SourceRecord` in `sources`.
2. **Selected year is never conflated with observation year.** Archival surveys happen in discrete epochs (for Dallas: 1892, 1905, 1921, 1930, 1945, 1958, and the contemporary baseline). When a user scrubs the timeline to an intermediate year such as 1908, `resolveObservationForYear()` displays the nearest genuine observation (1905) and surfaces an explicit disclosure string (`"1905 observation — nearest available source to 1908."`). Equidistant ties break conservatively toward the earlier observation.
3. **Absence outside mapped coverage is never demolition.** Sanborn sheets cover only the blocks surveyed in a given volume and year. Before `detectUrbanChange(fromYear, toYear)` labels a missing building as `demolished` (or a newly appearing building as `constructed`), it checks the structure's centroid against the comparison epoch's `CoveragePolygon` mask. Unless demolition or construction is independently documented in temporal bounds, an unmatched structure outside mapped coverage is classified as `unobserved` and excluded from change denominators.
4. **Confidence stays multi-dimensional.** Historical certainty cannot be compressed into a single percentage score without losing meaning—a building can have an exact demolition date from a newspaper while its pre-1900 rear wing footprint is only block-approximate. Every entity therefore carries a four-axis `ConfidenceProfile`:
   - `sourceReliability`: `primary_institutional` | `secondary_archival` | `contemporary_survey`
   - `spatialPrecision`: `footprint_verified` | `parcel_verified` | `block_approximate` | `corridor_approximate`
   - `temporalPrecision`: `exact_date` | `year_documented` | `interval_bounded` | `approximate`
   - `interpretiveCertainty`: `corroborated` | `documented_single_source` | `inferred` | `conflicted`
5. **Valid time is separated from record time.** `TemporalBounds` stores when a building or occupancy existed in the world (`earliestKnown`, `latestKnown`, `earliestPossibleConstruction`, `latestPossibleConstruction`, `earliestPossibleDemolition`, `latestPossibleDemolition`) separately from `recordTime` (the ISO 8601 timestamp when the record was entered or verified). Conflicting archival claims remain visible with `reviewStatus: "conflicted"` and a `conflictNote`; rejected candidates (`reviewStatus: "rejected"`) are blocked from published bundles by `validateDataset()`.

## 2. Source Hierarchy & Scale Discipline

Not every archival raster supports building-footprint extraction. Each source class in Dallas is restricted to the analytical tasks its scale and geometry can actually support:

| Source Class | Typical Scale / Resolution | Allowed Analytical Uses | Prohibited Uses |
| :--- | :--- | :--- | :--- |
| **Sanborn Fire Insurance Maps** (1892, 1905, 1921) | ~1:600 (50 ft = 1 in) | Building footprints, story counts, construction material, primary use, street numbers, Evidence Lens crops | Exact parapet/spire heights; asserting demolition outside sheet extent |
| **SMU Aerial Photography** (1930 Fairchild, 1945 USDA) | ~1:4,800–1:12,000 (unrectified aerial scans) | Block presence/absence confirmation, roof massing verification, Trinity River floodway & rail corridor tracking | Sub-meter parcel boundaries; claiming orthophoto accuracy (tall buildings show radial relief displacement) |
| **USGS 1:24,000 Topographic Quad** (1958 Dallas) | 1:24,000 | Regional street grid, rail lines, highways, floodway & river infrastructure context | Individual downtown building footprint extraction or demolition claims |
| **Dallas City Directories** (1902, 1918, 1930) | Tabular street/business listings | Organization occupancies, tenant roles, historical street numbering & renumberings | Sole proof of exact polygon geometry |
| **Archival Ground Photographs** (SMU George W. Cook, Wikimedia Commons) | Perspective photographs | Architectural appearance, facade/story corroboration, streetscape context | Unverified camera coordinates (unknown positions remain `cameraLocation: null` with honest `locationCertainty`) |
| **OpenStreetMap Contemporary Baseline** | Contemporary vector survey | Surviving structure footprints, modern street intersection GCP reference, present-day context | Back-projecting modern footprints onto vanished historic structures without archival evidence |

Detailed procedures for map registration and Sanborn symbol reading live in [georeferencing-protocol.md](research/methodology/georeferencing-protocol.md) and [sanborn-interpretation-guide.md](research/methodology/sanborn-interpretation-guide.md).

## 3. Spatiotemporal Modeling & Lifespan Evaluation

### Structure Active State (`@ghost-earth/temporal-engine`)
`evaluateStructureTemporalState(structure, year)` evaluates five distinct states instead of a binary visible/hidden flag:
- `documented_present`: Either a direct `footprintObservation` exists for `year`, or `year` falls inside `[earliestKnown, latestKnown]`.
- `before_construction`: `year` precedes `earliestPossibleConstruction` (or `earliestKnown` when `kind === "exact"`).
- `after_demolition`: `year` follows `latestPossibleDemolition` (or `latestKnown` for an exact-bounded vanished structure).
- `uncertain`: `year` falls inside a construction uncertainty window `[earliestPossibleConstruction, latestPossibleConstruction)` or a demolition uncertainty window `[earliestPossibleDemolition, latestPossibleDemolition]`, or bounds are insufficient.
- `inferred_present`: `year` falls strictly after confirmed construction (`latestPossibleConstruction ?? earliestKnown`) and before earliest possible demolition (or on a surviving/altered structure with no demolition bound).

### Vertical Location Succession
When a user opens a place dossier, `buildLocationSuccession()` orders every non-rejected `Structure` and `HistoricalEvent` linked to that `placeId`, attaches documented `Occupancy` organization names, and inserts explicit `undocumented_gap` entries whenever two sequential structure phases have a gap exceeding one year with no intervening event—or when the last vanished structure ended more than two years before the contemporary baseline without a documented successor.

## 4. Spatial Analysis Methods (`@ghost-earth/spatial-engine`)

### Local Metric Projection
All persisted geometries use WGS84 (`EPSG:4326`) `[longitude, latitude]` coordinates. Because degree distances shrink longitudinally with cosine of latitude, geometric area and distance calculations in the browser project coordinates into local tangent-plane meters around `dataset.city.centroid` (`[-96.8015, 32.7805]` for Dallas) using standard WGS84 meridional and prime-vertical degree-length expansions:
- Point-to-point distances use the great-circle Haversine formula (`EARTH_RADIUS_M = 6,371,008.8 m`).
- Polygon areas use planar Shoelace integration on exterior rings minus interior holes.
- Polygon intersection and Intersection-over-Union (IoU) triangulate arbitrary simple (including concave) rings via ear-clipping and clip triangle pairs with Sutherland–Hodgman, then account for interior holes by inclusion-exclusion.

### Spatial X-Ray Point Excavation
`runSpatialXRay(dataset, point, radiusMeters)` tests every epoch in chronological order:
- A structure or observation matches if its distance to `point` is within `max(radiusMeters, positionalUncertaintyMeters)`, distinguishing `direct_hit` (`distance === 0`) from `uncertainty_radius` hits.
- Every epoch also checks `pointInPolygon(point, coveragePolygon)`. If the coordinate falls outside an epoch's mapped coverage, the result emits a `SpatialCoverageGap` explaining that absence of footprints does not imply vacant land.

### Coverage-Controlled Urban Change Detection
`detectUrbanChange(dataset, fromYear, toYear)` aligns snapshots between the nearest epochs for `fromYear` and `toYear`:
1. Structures sharing the same canonical `structureId` match first.
2. Unlinked footprints match spatially if `IoU >= 0.15` (or `IoU > 0.05` and centroid distance `<= 20 m`), **except** when a `REPLACED_BY` / `PRECEDED_BY` edge or documented demolition date proves the earlier structure was torn down and replaced on the same lot.
3. Matched pairs are classified as `expanded` (`areaRatio >= 1.15`), `reduced` (`areaRatio <= 0.85`), `use_changed` (`primaryUseCategory` changed), or `persisting`.
4. Unmatched earlier structures are classified as `demolished` only if covered by the later epoch's `CoveragePolygon` mask or explicitly documented demolished on/before `toYear`; otherwise they become `unobserved`. The symmetric check guards `constructed` vs `unobserved` for unmatched later structures.

### Urban Morphology & Denominator Transparency
`computeUrbanMorphology(dataset, year)` reports structure counts, total/mean/median/interquartile footprint areas, 5 size buckets (`< 250 m²` through `≥ 10,000 m²`), land-use composition, and persistence rate relative to the earliest epoch. Every morphology report explicitly discloses:
- `denominatorAreaM2` (sum of that epoch's `CoveragePolygon` areas, or `city.bbox` fallback when no coverage polygon exists)
- `studyExtent` (`description`, `bbox`, `coveragePolygonCount`)
- `persistenceVsEarliestEpoch` (calculated strictly over baseline footprints that are comparable—never counting unobserved baseline structures as demolitions)
- `method` and `coverageNote`

### Schematic 3D Massing Disclosure
3D Reconstruction mode extrudes building footprints using `estimatedHeightMeters`. Because Sanborn maps record story counts (and occasional parapet heights) rather than architectural elevation surveys, every `Structure` requires a non-empty `heightDerivationNote` documenting the formula or source behind its height estimate (for example, documented floor count multiplied by a standard commercial floor-to-floor height, or architectural record height when published). The 3D viewport also displays a persistent on-canvas banner clarifying that extrusions are schematic massing models, not photographic facade reconstructions.

## 5. Evidence Lens & Deterministic "Ask the Past"

- **Evidence Lens**: Claims anchored to a map sheet store an `evidenceRegion: { sheetId, x, y, width, height, caption }` computed directly from the entity's coordinates inverted through the sheet's exact pixel geotransform. Opening the Evidence Lens displays that actual archival scan cropped and framed onto the structure alongside the full institutional citation and source URL. Claims drawn from city directories or archival texts omit `evidenceRegion` and disclose that they are textual records without a map crop.
- **Ask the Past**: Rather than relying on an ungrounded statistical text generator that could invent buildings or dates, `askThePast()` runs a deterministic intent parser and retrieval synthesizer over the validated `GhostEarthDataset`. Every synthesized statement attaches inline `[sourceId]` citations drawn strictly from `dataset.sources`, returns matching entity IDs so the map can highlight them, and reports an explicit evidence gap whenever the dataset lacks sources to answer a query.
