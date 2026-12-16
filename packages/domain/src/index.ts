// Core spatiotemporal domain model for Ghost Earth.
// Designed as a city-agnostic, archival-grade schema (initial module: Dallas, TX).

// ---------------------------------------------------------------------------
// Spatial Primitives (WGS84 / EPSG:4326 lon/lat)
// ---------------------------------------------------------------------------

/** WGS84 coordinate ordered strictly as [longitude, latitude]. */
export type LonLat = [number, number];

/** WGS84 bounding box ordered as [minLon, minLat, maxLon, maxLat]. */
export type BBox = [number, number, number, number];

export interface GeoJSONPoint {
  type: "Point";
  coordinates: LonLat;
}

export interface GeoJSONLineString {
  type: "LineString";
  coordinates: LonLat[];
}

export interface GeoJSONPolygon {
  type: "Polygon";
  coordinates: LonLat[][];
}

export interface GeoJSONMultiPolygon {
  type: "MultiPolygon";
  coordinates: LonLat[][][];
}

export type GeoJSONGeometry =
  | GeoJSONPoint
  | GeoJSONLineString
  | GeoJSONPolygon
  | GeoJSONMultiPolygon;

export type GeometryType = GeoJSONGeometry["type"];

export const GEOMETRY_TYPES = [
  "Point",
  "LineString",
  "Polygon",
  "MultiPolygon",
] as const;

export const DALLAS_DEFAULT_CENTROID: LonLat = [-96.8015, 32.7805];
export const DALLAS_DEFAULT_BBOX: BBox = [-96.9, 32.72, -96.7, 32.85];

// ---------------------------------------------------------------------------
// Provenance, Confidence, Temporal & Review Enumerations
// ---------------------------------------------------------------------------

export const SOURCE_RELIABILITY_VALUES = [
  "primary_institutional",
  "secondary_archival",
  "contemporary_survey",
] as const;
export type SourceReliability = (typeof SOURCE_RELIABILITY_VALUES)[number];

export const SPATIAL_PRECISION_VALUES = [
  "footprint_verified",
  "parcel_verified",
  "block_approximate",
  "corridor_approximate",
] as const;
export type SpatialPrecision = (typeof SPATIAL_PRECISION_VALUES)[number];

export const TEMPORAL_PRECISION_VALUES = [
  "exact_date",
  "year_documented",
  "interval_bounded",
  "approximate",
] as const;
export type TemporalPrecision = (typeof TEMPORAL_PRECISION_VALUES)[number];

export const INTERPRETIVE_CERTAINTY_VALUES = [
  "corroborated",
  "documented_single_source",
  "inferred",
  "conflicted",
] as const;
export type InterpretiveCertainty = (typeof INTERPRETIVE_CERTAINTY_VALUES)[number];

/**
 * Four independent, human-readable confidence dimensions.
 * Never collapsed into a single opaque percentage score.
 */
export interface ConfidenceProfile {
  sourceReliability: SourceReliability;
  spatialPrecision: SpatialPrecision;
  temporalPrecision: TemporalPrecision;
  interpretiveCertainty: InterpretiveCertainty;
  notes?: string;
}

export const REVIEW_STATUS_VALUES = [
  "pending",
  "reviewed",
  "corroborated",
  "conflicted",
  "rejected",
] as const;
export type ReviewStatus = (typeof REVIEW_STATUS_VALUES)[number];

export const STRUCTURE_STATUS_VALUES = [
  "vanished",
  "surviving",
  "altered",
  "unresolved",
] as const;
export type StructureStatus = (typeof STRUCTURE_STATUS_VALUES)[number];

export const GRAPH_EDGE_TYPES = [
  "OCCUPIED_BY",
  "LOCATED_AT",
  "REPLACED_BY",
  "PRECEDED_BY",
  "DOCUMENTED_IN",
  "DERIVED_FROM",
  "SAME_ENTITY_AS",
  "ADJACENT_TO",
  "ALTERED_BY",
] as const;
export type GraphEdgeType = (typeof GRAPH_EDGE_TYPES)[number];

export const SOURCE_TYPES = [
  "sanborn_map",
  "aerial_photograph",
  "city_directory",
  "archival_photograph",
  "newspaper",
  "official_survey",
  "municipal_record",
  "contemporary_vector",
  "secondary_monograph",
  "other",
] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const EPOCH_TYPES = [
  "historical_map",
  "aerial_imagery",
  "directory_snapshot",
  "contemporary_baseline",
  "composite",
] as const;
export type EpochType = (typeof EPOCH_TYPES)[number];

export const GEOREF_METHODS = [
  "affine",
  "tps",
  "polynomial_1",
  "polynomial_2",
  "projective",
  "allmaps",
  "manual_gcp",
  "native_georeferenced",
] as const;
export type GeorefMethod = (typeof GEOREF_METHODS)[number];

export const PLACE_TYPES = [
  "parcel",
  "building_site",
  "block",
  "intersection",
  "corridor",
  "district",
  "landmark",
  "plaza",
  "depot_site",
] as const;
export type PlaceType = (typeof PLACE_TYPES)[number];

export const STRUCTURE_USE_CATEGORIES = [
  "commercial",
  "industrial",
  "residential",
  "civic",
  "religious",
  "hospitality",
  "entertainment",
  "rail_transport",
  "mixed_use",
  "warehouse",
  "office",
  "unknown",
] as const;
export type StructureUseCategory = (typeof STRUCTURE_USE_CATEGORIES)[number];

export const ORGANIZATION_TYPES = [
  "business",
  "civic",
  "religious",
  "cultural",
  "railroad",
  "educational",
  "publisher",
  "hospitality",
  "industrial",
  "other",
] as const;
export type OrganizationType = (typeof ORGANIZATION_TYPES)[number];

export const EXTRACTION_METHODS = [
  "manual_digitization",
  "sanborn_footprint_trace",
  "aerial_interpretation",
  "directory_geocoding",
  "osm_import",
  "archival_triangulation",
  "survey_transcription",
] as const;
export type ExtractionMethod = (typeof EXTRACTION_METHODS)[number];

export const EVENT_TYPES = [
  "construction",
  "demolition",
  "fire",
  "flood",
  "renovation",
  "urban_renewal",
  "infrastructure",
  "civic",
  "commercial",
  "cultural",
  "disaster",
  "other",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const PHOTO_LOCATION_CERTAINTY_VALUES = [
  "exact_camera_position",
  "intersection_approximate",
  "block_approximate",
  "corridor_approximate",
  "city_unplaced",
] as const;
export type PhotoLocationCertainty = (typeof PHOTO_LOCATION_CERTAINTY_VALUES)[number];

export const INFRASTRUCTURE_TYPES = [
  "railway",
  "streetcar",
  "interurban",
  "viaduct",
  "bridge",
  "river_channel",
  "levee",
  "highway",
  "utility",
] as const;
export type InfrastructureType = (typeof INFRASTRUCTURE_TYPES)[number];

export const COVERAGE_KINDS = [
  "full_footprint_mapping",
  "aerial_orthophoto",
  "partial_block_mapping",
  "corridor_survey",
  "contemporary_osm",
] as const;
export type CoverageKind = (typeof COVERAGE_KINDS)[number];

export const ENTITY_TYPES = [
  "place",
  "structure",
  "organization",
  "occupancy",
  "event",
  "infrastructure",
  "city",
] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

export const VALID_TIME_KINDS = ["exact", "approx"] as const;
export type ValidTimeKind = (typeof VALID_TIME_KINDS)[number];

// ---------------------------------------------------------------------------
// Evidence & Temporal Bounds
// ---------------------------------------------------------------------------

/** Pixel bounding box on a raster historical map sheet (origin at top-left). */
export interface PixelCropBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Evidence crop region referencing a specific map sheet and pixel crop box. */
export interface EvidenceRegion extends PixelCropBox {
  sheetId: string;
  caption?: string;
}

/** Provenance pointer attached to an Observation. */
export interface EvidenceRef {
  sourceId: string;
  sheetId?: string;
  pageOrPlate?: string;
  quote?: string;
  cropBox?: PixelCropBox;
}

/**
 * Separates historical valid time (when an entity/fact existed in the world)
 * from recordTime (ISO 8601 timestamp when the record was created/verified).
 */
export interface TemporalBounds {
  kind: ValidTimeKind;
  earliestKnown: number | null;
  latestKnown: number | null;
  earliestPossibleConstruction: number | null;
  latestPossibleConstruction: number | null;
  earliestPossibleDemolition: number | null;
  latestPossibleDemolition: number | null;
  displayLabel?: string;
  /** Transaction/record creation timestamp in ISO 8601 format. */
  recordTime: string;
}

// ---------------------------------------------------------------------------
// Core Entities
// ---------------------------------------------------------------------------

export interface StreetRenameRecord {
  historicalName: string;
  modernName: string;
  effectiveYear?: number;
  notes?: string;
  sourceId?: string;
}

export interface CityModule {
  id: string;
  name: string;
  subtitle?: string;
  region: string;
  country: string;
  crs: string;
  centroid: LonLat;
  bbox: BBox;
  /** Tighter downtown research core when city.bbox is a wider exploration extent. */
  downtownStudyBbox?: BBox;
  studyAreaDescription: string;
  defaultYear: number;
  historicalCorridors?: string[];
  streetRenameNotes?: StreetRenameRecord[];
}

export interface SourceRecord {
  id: string;
  title: string;
  shortTitle?: string;
  institution: string;
  sourceType: SourceType;
  dateLabel: string;
  year: number | null;
  url?: string;
  manifestUrl?: string;
  callNumber?: string;
  collection?: string;
  rights: string;
  citation: string;
  reliability: SourceReliability;
  notes?: string;
  retrievedAt?: string;
}

export interface EpochDefinition {
  id: string;
  year: number;
  label: string;
  dateLabel: string;
  epochType: EpochType;
  primarySourceIds: string[];
  mapSheetIds: string[];
  coveragePolygonIds: string[];
  summary: string;
  isBaseline?: boolean;
}

export interface GeorefControlPoint {
  id: string;
  pixelX: number;
  pixelY: number;
  lon: number;
  lat: number;
  label?: string;
  residualMeters?: number;
}

export interface GeorefMetadata {
  version: string;
  method: GeorefMethod;
  crs: string;
  controlPoints: GeorefControlPoint[];
  rmsErrorMeters: number | null;
  maxResidualMeters?: number | null;
  estimatedUncertaintyMeters: number;
  georeferencedBy?: string;
  georeferencedAt?: string;
  notes?: string;
}

export interface HistoricalMapSheet {
  id: string;
  sourceId: string;
  epochId: string;
  year: number;
  title: string;
  sheetNumber?: string;
  volume?: string;
  imageUrl: string;
  thumbnailUrl?: string;
  tileUrlTemplate?: string;
  imageWidthPx: number;
  imageHeightPx: number;
  bounds: BBox;
  /** Optional corner coordinates [topLeft, topRight, bottomRight, bottomLeft] for raster draping. */
  cornerCoordinates?: [LonLat, LonLat, LonLat, LonLat];
  coveragePolygon?: GeoJSONPolygon;
  georef: GeorefMetadata;
  scaleLabel?: string;
  reviewStatus: ReviewStatus;
}

export interface HistoricalAddressRecord {
  address: string;
  streetName?: string;
  houseNumber?: string;
  blockNumber?: string;
  validFromYear?: number | null;
  validToYear?: number | null;
  sourceId?: string;
  notes?: string;
}

export interface Place {
  id: string;
  name: string;
  alternateNames: string[];
  placeType: PlaceType;
  modernAddress?: string;
  historicalAddresses: HistoricalAddressRecord[];
  corridor?: string;
  neighborhood?: string;
  geometry: GeoJSONPolygon | GeoJSONPoint;
  centroid: LonLat;
  contemporaryContext: string;
  summary: string;
  temporalBounds: TemporalBounds;
  confidence: ConfidenceProfile;
  reviewStatus: ReviewStatus;
  sourceIds: string[];
  tags?: string[];
}

export interface StructureFootprintObservation {
  observationId: string;
  epochId: string;
  year: number;
  geometry: GeoJSONPolygon;
  areaM2?: number;
  stories?: number | null;
  use?: string;
  primaryUseCategory?: StructureUseCategory;
  positionalUncertaintyMeters: number;
  sourceId: string;
}

export interface Structure {
  id: string;
  placeId: string;
  name: string;
  alternateNames?: string[];
  status: StructureStatus;
  geometry: GeoJSONPolygon;
  centroid: LonLat;
  stories: number | null;
  estimatedHeightMeters: number | null;
  heightDerivationNote: string;
  material: string | null;
  historicalUses: string[];
  primaryUseCategory: StructureUseCategory;
  architecturalStyle: string | null;
  architect?: string | null;
  summary: string;
  temporalBounds: TemporalBounds;
  confidence: ConfidenceProfile;
  reviewStatus: ReviewStatus;
  sourceIds: string[];
  footprintObservations: StructureFootprintObservation[];
  demolitionNote?: string;
  contemporaryReplacement?: string;
}

export interface Organization {
  id: string;
  name: string;
  alternateNames?: string[];
  organizationType: OrganizationType;
  industry?: string;
  summary: string;
  temporalBounds: TemporalBounds;
  confidence: ConfidenceProfile;
  reviewStatus: ReviewStatus;
  sourceIds: string[];
}

export interface Occupancy {
  id: string;
  organizationId: string;
  placeId: string;
  structureId?: string | null;
  role: string;
  addressAsRecorded?: string;
  floorOrSuite?: string;
  summary?: string;
  temporalBounds: TemporalBounds;
  confidence: ConfidenceProfile;
  reviewStatus: ReviewStatus;
  sourceIds: string[];
}

export interface Observation {
  id: string;
  entityId: string;
  entityType: Exclude<EntityType, "city">;
  epochId: string;
  sourceId: string;
  observationDate: string;
  observationYear: number;
  geometry: GeoJSONGeometry;
  geometryType: GeometryType;
  crs: string;
  extractionMethod: ExtractionMethod;
  georefVersion: string;
  positionalUncertaintyMeters: number;
  reviewStatus: ReviewStatus;
  evidenceRef: EvidenceRef;
  notes?: string;
}

export interface HistoricalEvent {
  id: string;
  title: string;
  eventType: EventType;
  dateLabel: string;
  year: number;
  endYear?: number | null;
  summary: string;
  placeIds: string[];
  structureIds: string[];
  organizationIds?: string[];
  geometry?: GeoJSONGeometry;
  temporalBounds: TemporalBounds;
  confidence: ConfidenceProfile;
  reviewStatus: ReviewStatus;
  sourceIds: string[];
}

export interface HistoricalClaim {
  id: string;
  subjectEntityId: string;
  subjectEntityType: EntityType;
  predicate: string;
  statement: string;
  yearRange?: [number | null, number | null];
  sourceIds: string[];
  evidenceRegion?: EvidenceRegion | null;
  confidence: ConfidenceProfile;
  reviewStatus: ReviewStatus;
  conflictNote?: string;
}

export interface GraphEdge {
  id: string;
  type: GraphEdgeType;
  fromId: string;
  toId: string;
  label?: string;
  temporalBounds?: TemporalBounds;
  confidence: ConfidenceProfile;
  sourceIds: string[];
  notes?: string;
}

export interface ArchivalPhotograph {
  id: string;
  sourceId: string;
  institution: string;
  title: string;
  dateLabel: string;
  year: number | null;
  subject: string;
  description?: string;
  cameraLocation: LonLat | null;
  viewBearingDeg: number | null;
  locationCertainty: PhotoLocationCertainty;
  rights: string;
  sourceUrl: string;
  imageUrl: string;
  thumbnailUrl: string;
  relatedEntityIds: string[];
  reviewStatus?: ReviewStatus;
}

export interface HistoricalInfrastructure {
  id: string;
  name: string;
  infrastructureType: InfrastructureType;
  status: StructureStatus;
  geometry: GeoJSONLineString | GeoJSONPolygon;
  summary: string;
  operator?: string;
  temporalBounds: TemporalBounds;
  confidence: ConfidenceProfile;
  reviewStatus: ReviewStatus;
  sourceIds: string[];
  relatedPlaceIds?: string[];
}

export interface CoveragePolygon {
  id: string;
  epochId: string;
  year: number;
  mapSheetId?: string;
  sourceId: string;
  label: string;
  coverageKind: CoverageKind;
  geometry: GeoJSONPolygon | GeoJSONMultiPolygon;
  areaM2?: number;
  notes?: string;
}

export interface GhostEarthDataset {
  schemaVersion: string;
  generatedAt: string;
  city: CityModule;
  sources: SourceRecord[];
  epochs: EpochDefinition[];
  mapSheets: HistoricalMapSheet[];
  places: Place[];
  structures: Structure[];
  organizations: Organization[];
  occupancies: Occupancy[];
  observations: Observation[];
  events: HistoricalEvent[];
  claims: HistoricalClaim[];
  edges: GraphEdge[];
  photographs: ArchivalPhotograph[];
  infrastructure: HistoricalInfrastructure[];
  coveragePolygons: CoveragePolygon[];
}

// ---------------------------------------------------------------------------
// Domain Runtime Helpers
// ---------------------------------------------------------------------------

/** Formats a snake_case confidence dimension label into Title Case for UI display. */
export function formatConfidenceDimensionLabel(
  value:
    | SourceReliability
    | SpatialPrecision
    | TemporalPrecision
    | InterpretiveCertainty,
): string {
  return value
    .split("_")
    .map((part) => (part.length > 0 ? `${part[0]!.toUpperCase()}${part.slice(1)}` : part))
    .join(" ");
}

/** Checks that a coordinate pair is a finite WGS84 [longitude, latitude] tuple. */
export function isValidWgs84LonLat(coord: readonly number[]): coord is LonLat {
  if (coord.length !== 2) return false;
  const lon = coord[0];
  const lat = coord[1];
  if (lon === undefined || lat === undefined) return false;
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return false;
  return lon >= -180 && lon <= 180 && lat >= -90 && lat <= 90;
}

/** Checks that a GeoJSON polygon linear ring has >= 4 valid vertices and is closed. */
export function isClosedLinearRing(ring: readonly LonLat[]): boolean {
  if (ring.length < 4) return false;
  for (const pt of ring) {
    if (!isValidWgs84LonLat(pt)) return false;
  }
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (!first || !last) return false;
  return first[0] === last[0] && first[1] === last[1];
}
