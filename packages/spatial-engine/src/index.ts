export {
  bboxAreaM2,
  computePolygonIntersectionAreaM2,
  computePolygonIoU,
  distanceMeters,
  distancePointToLineStringMeters,
  distancePointToPolygonMeters,
  pointInPolygon,
  pointInRing,
  polygonAreaM2,
  polygonCentroid,
  projectToLocalMeters,
  unprojectFromLocalMeters,
} from "./geometry.js";

export {
  runSpatialXRay,
  type SpatialCoverageGap,
  type SpatialXRayEpochLayer,
  type SpatialXRayObservationHit,
  type SpatialXRayResult,
} from "./xray.js";

export {
  detectUrbanChange,
  type ChangeDetectionOptions,
  type EpochFootprintSnapshot,
  type UrbanChangeClassification,
  type UrbanChangeItem,
  type UrbanChangeReport,
  type UrbanChangeSummary,
} from "./change-detection.js";

export {
  computeUrbanMorphology,
  type FootprintAreaDistribution,
  type FootprintSizeBucket,
  type LandUseMorphologySlice,
  type PersistenceMetric,
  type UrbanMorphologyReport,
} from "./morphology.js";

export {
  resolveHistoricalAddress,
  type AddressMatch,
  type AddressMatchKind,
  type AddressResolutionResult,
} from "./address.js";
