import { z } from "zod";
import {
  COVERAGE_KINDS,
  ENTITY_TYPES,
  EPOCH_TYPES,
  EVENT_TYPES,
  EXTRACTION_METHODS,
  GEOMETRY_TYPES,
  GEOREF_METHODS,
  GRAPH_EDGE_TYPES,
  INFRASTRUCTURE_TYPES,
  INTERPRETIVE_CERTAINTY_VALUES,
  ORGANIZATION_TYPES,
  PHOTO_LOCATION_CERTAINTY_VALUES,
  PLACE_TYPES,
  REVIEW_STATUS_VALUES,
  SOURCE_RELIABILITY_VALUES,
  SOURCE_TYPES,
  SPATIAL_PRECISION_VALUES,
  STRUCTURE_STATUS_VALUES,
  STRUCTURE_USE_CATEGORIES,
  TEMPORAL_PRECISION_VALUES,
  VALID_TIME_KINDS,
  isClosedLinearRing,
  type BBox,
  type GeoJSONGeometry,
  type GeoJSONPolygon,
  type GhostEarthDataset,
  type LonLat,
  type ReviewStatus,
  type StructureStatus,
  type TemporalBounds,
} from "@ghost-earth/domain";

// ---------------------------------------------------------------------------
// Spatial Zod Schemas
// ---------------------------------------------------------------------------

export const LonLatSchema = z.tuple([
  z.number().finite().min(-180).max(180),
  z.number().finite().min(-90).max(90),
]);

export const BBoxSchema = z
  .tuple([
    z.number().finite().min(-180).max(180),
    z.number().finite().min(-90).max(90),
    z.number().finite().min(-180).max(180),
    z.number().finite().min(-90).max(90),
  ])
  .refine(([minLon, minLat, maxLon, maxLat]) => minLon < maxLon && minLat < maxLat, {
    message: "BBox must satisfy minLon < maxLon and minLat < maxLat",
  });

export const GeoJSONPointSchema = z.object({
  type: z.literal("Point"),
  coordinates: LonLatSchema,
});

export const GeoJSONLineStringSchema = z.object({
  type: z.literal("LineString"),
  coordinates: z.array(LonLatSchema).min(2),
});

export const GeoJSONPolygonSchema = z.object({
  type: z.literal("Polygon"),
  coordinates: z.array(z.array(LonLatSchema).min(3)).min(1),
});

export const GeoJSONMultiPolygonSchema = z.object({
  type: z.literal("MultiPolygon"),
  coordinates: z.array(z.array(z.array(LonLatSchema).min(3)).min(1)).min(1),
});

export const GeoJSONGeometrySchema = z.discriminatedUnion("type", [
  GeoJSONPointSchema,
  GeoJSONLineStringSchema,
  GeoJSONPolygonSchema,
  GeoJSONMultiPolygonSchema,
]);

// ---------------------------------------------------------------------------
// Enumeration & Provenance Zod Schemas
// ---------------------------------------------------------------------------

export const SourceReliabilitySchema = z.enum(SOURCE_RELIABILITY_VALUES);
export const SpatialPrecisionSchema = z.enum(SPATIAL_PRECISION_VALUES);
export const TemporalPrecisionSchema = z.enum(TEMPORAL_PRECISION_VALUES);
export const InterpretiveCertaintySchema = z.enum(INTERPRETIVE_CERTAINTY_VALUES);
export const ReviewStatusSchema = z.enum(REVIEW_STATUS_VALUES);
export const StructureStatusSchema = z.enum(STRUCTURE_STATUS_VALUES);
export const GraphEdgeTypeSchema = z.enum(GRAPH_EDGE_TYPES);
export const SourceTypeSchema = z.enum(SOURCE_TYPES);
export const EpochTypeSchema = z.enum(EPOCH_TYPES);
export const GeorefMethodSchema = z.enum(GEOREF_METHODS);
export const PlaceTypeSchema = z.enum(PLACE_TYPES);
export const StructureUseCategorySchema = z.enum(STRUCTURE_USE_CATEGORIES);
export const OrganizationTypeSchema = z.enum(ORGANIZATION_TYPES);
export const ExtractionMethodSchema = z.enum(EXTRACTION_METHODS);
export const EventTypeSchema = z.enum(EVENT_TYPES);
export const PhotoLocationCertaintySchema = z.enum(PHOTO_LOCATION_CERTAINTY_VALUES);
export const InfrastructureTypeSchema = z.enum(INFRASTRUCTURE_TYPES);
export const CoverageKindSchema = z.enum(COVERAGE_KINDS);
export const EntityTypeSchema = z.enum(ENTITY_TYPES);
export const GeometryTypeSchema = z.enum(GEOMETRY_TYPES);
export const ValidTimeKindSchema = z.enum(VALID_TIME_KINDS);

export const ConfidenceProfileSchema = z.object({
  sourceReliability: SourceReliabilitySchema,
  spatialPrecision: SpatialPrecisionSchema,
  temporalPrecision: TemporalPrecisionSchema,
  interpretiveCertainty: InterpretiveCertaintySchema,
  notes: z.string().optional(),
});

export const PixelCropBoxSchema = z.object({
  x: z.number().finite().min(0),
  y: z.number().finite().min(0),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
});

export const EvidenceRegionSchema = PixelCropBoxSchema.extend({
  sheetId: z.string().min(1),
  caption: z.string().optional(),
});

export const EvidenceRefSchema = z.object({
  sourceId: z.string().min(1),
  sheetId: z.string().min(1).optional(),
  pageOrPlate: z.string().optional(),
  quote: z.string().optional(),
  cropBox: PixelCropBoxSchema.optional(),
});

export const TemporalBoundsSchema = z.object({
  kind: ValidTimeKindSchema,
  earliestKnown: z.number().int().nullable(),
  latestKnown: z.number().int().nullable(),
  earliestPossibleConstruction: z.number().int().nullable(),
  latestPossibleConstruction: z.number().int().nullable(),
  earliestPossibleDemolition: z.number().int().nullable(),
  latestPossibleDemolition: z.number().int().nullable(),
  displayLabel: z.string().optional(),
  recordTime: z.string().datetime({ offset: true }),
});

// ---------------------------------------------------------------------------
// Core Entity Zod Schemas
// ---------------------------------------------------------------------------

export const StreetRenameRecordSchema = z.object({
  historicalName: z.string().min(1),
  modernName: z.string().min(1),
  effectiveYear: z.number().int().optional(),
  notes: z.string().optional(),
  sourceId: z.string().min(1).optional(),
});

export const CityModuleSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  subtitle: z.string().optional(),
  region: z.string().min(1),
  country: z.string().min(1),
  crs: z.string().min(1),
  centroid: LonLatSchema,
  bbox: BBoxSchema,
  /** Tighter downtown research core when city.bbox is a wider exploration extent. */
  downtownStudyBbox: BBoxSchema.optional(),
  studyAreaDescription: z.string().min(1),
  defaultYear: z.number().int(),
  historicalCorridors: z.array(z.string().min(1)).optional(),
  streetRenameNotes: z.array(StreetRenameRecordSchema).optional(),
});

export const SourceRecordSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  shortTitle: z.string().optional(),
  institution: z.string().min(1),
  sourceType: SourceTypeSchema,
  dateLabel: z.string().min(1),
  year: z.number().int().nullable(),
  url: z.string().optional(),
  manifestUrl: z.string().optional(),
  callNumber: z.string().optional(),
  collection: z.string().optional(),
  rights: z.string().min(1),
  citation: z.string().min(1),
  reliability: SourceReliabilitySchema,
  notes: z.string().optional(),
  retrievedAt: z.string().datetime({ offset: true }).optional(),
});

export const EpochDefinitionSchema = z.object({
  id: z.string().min(1),
  year: z.number().int(),
  label: z.string().min(1),
  dateLabel: z.string().min(1),
  epochType: EpochTypeSchema,
  primarySourceIds: z.array(z.string().min(1)),
  mapSheetIds: z.array(z.string().min(1)),
  coveragePolygonIds: z.array(z.string().min(1)),
  summary: z.string().min(1),
  isBaseline: z.boolean().optional(),
});

export const GeorefControlPointSchema = z.object({
  id: z.string().min(1),
  pixelX: z.number().finite().min(0),
  pixelY: z.number().finite().min(0),
  lon: z.number().finite().min(-180).max(180),
  lat: z.number().finite().min(-90).max(90),
  label: z.string().optional(),
  residualMeters: z.number().finite().min(0).optional(),
});

export const GeorefMetadataSchema = z.object({
  version: z.string().min(1),
  method: GeorefMethodSchema,
  crs: z.string().min(1),
  controlPoints: z.array(GeorefControlPointSchema),
  rmsErrorMeters: z.number().finite().min(0).nullable(),
  maxResidualMeters: z.number().finite().min(0).nullable().optional(),
  estimatedUncertaintyMeters: z.number().finite().min(0),
  georeferencedBy: z.string().optional(),
  georeferencedAt: z.string().datetime({ offset: true }).optional(),
  notes: z.string().optional(),
});

export const HistoricalMapSheetSchema = z.object({
  id: z.string().min(1),
  sourceId: z.string().min(1),
  epochId: z.string().min(1),
  year: z.number().int(),
  title: z.string().min(1),
  sheetNumber: z.string().optional(),
  volume: z.string().optional(),
  imageUrl: z.string().min(1),
  thumbnailUrl: z.string().optional(),
  tileUrlTemplate: z.string().optional(),
  imageWidthPx: z.number().int().positive(),
  imageHeightPx: z.number().int().positive(),
  bounds: BBoxSchema,
  cornerCoordinates: z.tuple([LonLatSchema, LonLatSchema, LonLatSchema, LonLatSchema]).optional(),
  coveragePolygon: GeoJSONPolygonSchema.optional(),
  georef: GeorefMetadataSchema,
  scaleLabel: z.string().optional(),
  reviewStatus: ReviewStatusSchema,
});

export const HistoricalAddressRecordSchema = z.object({
  address: z.string().min(1),
  streetName: z.string().optional(),
  houseNumber: z.string().optional(),
  blockNumber: z.string().optional(),
  validFromYear: z.number().int().nullable().optional(),
  validToYear: z.number().int().nullable().optional(),
  sourceId: z.string().min(1).optional(),
  notes: z.string().optional(),
});

export const PlaceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  alternateNames: z.array(z.string()),
  placeType: PlaceTypeSchema,
  modernAddress: z.string().optional(),
  historicalAddresses: z.array(HistoricalAddressRecordSchema),
  corridor: z.string().optional(),
  neighborhood: z.string().optional(),
  geometry: z.discriminatedUnion("type", [GeoJSONPolygonSchema, GeoJSONPointSchema]),
  centroid: LonLatSchema,
  contemporaryContext: z.string().min(1),
  summary: z.string().min(1),
  temporalBounds: TemporalBoundsSchema,
  confidence: ConfidenceProfileSchema,
  reviewStatus: ReviewStatusSchema,
  sourceIds: z.array(z.string().min(1)),
  tags: z.array(z.string()).optional(),
});

export const StructureFootprintObservationSchema = z.object({
  observationId: z.string().min(1),
  epochId: z.string().min(1),
  year: z.number().int(),
  geometry: GeoJSONPolygonSchema,
  areaM2: z.number().finite().positive().optional(),
  stories: z.number().finite().positive().nullable().optional(),
  use: z.string().optional(),
  primaryUseCategory: StructureUseCategorySchema.optional(),
  positionalUncertaintyMeters: z.number().finite().min(0),
  sourceId: z.string().min(1),
});

export const StructureSchema = z.object({
  id: z.string().min(1),
  placeId: z.string().min(1),
  name: z.string().min(1),
  alternateNames: z.array(z.string()).optional(),
  status: StructureStatusSchema,
  geometry: GeoJSONPolygonSchema,
  centroid: LonLatSchema,
  stories: z.number().finite().positive().nullable(),
  estimatedHeightMeters: z.number().finite().positive().nullable(),
  heightDerivationNote: z.string().min(1),
  material: z.string().nullable(),
  historicalUses: z.array(z.string()),
  primaryUseCategory: StructureUseCategorySchema,
  architecturalStyle: z.string().nullable(),
  architect: z.string().nullable().optional(),
  summary: z.string().min(1),
  temporalBounds: TemporalBoundsSchema,
  confidence: ConfidenceProfileSchema,
  reviewStatus: ReviewStatusSchema,
  sourceIds: z.array(z.string().min(1)),
  footprintObservations: z.array(StructureFootprintObservationSchema),
  demolitionNote: z.string().optional(),
  contemporaryReplacement: z.string().optional(),
});

export const OrganizationSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  alternateNames: z.array(z.string()).optional(),
  organizationType: OrganizationTypeSchema,
  industry: z.string().optional(),
  summary: z.string().min(1),
  temporalBounds: TemporalBoundsSchema,
  confidence: ConfidenceProfileSchema,
  reviewStatus: ReviewStatusSchema,
  sourceIds: z.array(z.string().min(1)),
});

export const OccupancySchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  placeId: z.string().min(1),
  structureId: z.string().min(1).nullable().optional(),
  role: z.string().min(1),
  addressAsRecorded: z.string().optional(),
  floorOrSuite: z.string().optional(),
  summary: z.string().optional(),
  temporalBounds: TemporalBoundsSchema,
  confidence: ConfidenceProfileSchema,
  reviewStatus: ReviewStatusSchema,
  sourceIds: z.array(z.string().min(1)),
});

export const ObservationSchema = z.object({
  id: z.string().min(1),
  entityId: z.string().min(1),
  entityType: z.enum(["place", "structure", "organization", "occupancy", "event", "infrastructure"]),
  epochId: z.string().min(1),
  sourceId: z.string().min(1),
  observationDate: z.string().min(1),
  observationYear: z.number().int(),
  geometry: GeoJSONGeometrySchema,
  geometryType: GeometryTypeSchema,
  crs: z.string().min(1),
  extractionMethod: ExtractionMethodSchema,
  georefVersion: z.string().min(1),
  positionalUncertaintyMeters: z.number().finite().min(0),
  reviewStatus: ReviewStatusSchema,
  evidenceRef: EvidenceRefSchema,
  notes: z.string().optional(),
});

export const HistoricalEventSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  eventType: EventTypeSchema,
  dateLabel: z.string().min(1),
  year: z.number().int(),
  endYear: z.number().int().nullable().optional(),
  summary: z.string().min(1),
  placeIds: z.array(z.string().min(1)),
  structureIds: z.array(z.string().min(1)),
  organizationIds: z.array(z.string().min(1)).optional(),
  geometry: GeoJSONGeometrySchema.optional(),
  temporalBounds: TemporalBoundsSchema,
  confidence: ConfidenceProfileSchema,
  reviewStatus: ReviewStatusSchema,
  sourceIds: z.array(z.string().min(1)),
});

export const HistoricalClaimSchema = z.object({
  id: z.string().min(1),
  subjectEntityId: z.string().min(1),
  subjectEntityType: EntityTypeSchema,
  predicate: z.string().min(1),
  statement: z.string().min(1),
  yearRange: z.tuple([z.number().int().nullable(), z.number().int().nullable()]).optional(),
  sourceIds: z.array(z.string().min(1)),
  evidenceRegion: EvidenceRegionSchema.nullable().optional(),
  confidence: ConfidenceProfileSchema,
  reviewStatus: ReviewStatusSchema,
  conflictNote: z.string().optional(),
});

export const GraphEdgeSchema = z.object({
  id: z.string().min(1),
  type: GraphEdgeTypeSchema,
  fromId: z.string().min(1),
  toId: z.string().min(1),
  label: z.string().optional(),
  temporalBounds: TemporalBoundsSchema.optional(),
  confidence: ConfidenceProfileSchema,
  sourceIds: z.array(z.string().min(1)),
  notes: z.string().optional(),
});

export const ArchivalPhotographSchema = z.object({
  id: z.string().min(1),
  sourceId: z.string().min(1),
  institution: z.string().min(1),
  title: z.string().min(1),
  dateLabel: z.string().min(1),
  year: z.number().int().nullable(),
  subject: z.string().min(1),
  description: z.string().optional(),
  cameraLocation: LonLatSchema.nullable(),
  viewBearingDeg: z.number().finite().min(0).max(360).nullable(),
  locationCertainty: PhotoLocationCertaintySchema,
  rights: z.string().min(1),
  sourceUrl: z.string().min(1),
  imageUrl: z.string().min(1),
  thumbnailUrl: z.string().min(1),
  relatedEntityIds: z.array(z.string().min(1)),
  reviewStatus: ReviewStatusSchema.optional(),
});

export const HistoricalInfrastructureSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  infrastructureType: InfrastructureTypeSchema,
  status: StructureStatusSchema,
  geometry: z.discriminatedUnion("type", [GeoJSONLineStringSchema, GeoJSONPolygonSchema]),
  summary: z.string().min(1),
  operator: z.string().optional(),
  temporalBounds: TemporalBoundsSchema,
  confidence: ConfidenceProfileSchema,
  reviewStatus: ReviewStatusSchema,
  sourceIds: z.array(z.string().min(1)),
  relatedPlaceIds: z.array(z.string().min(1)).optional(),
});

export const CoveragePolygonSchema = z.object({
  id: z.string().min(1),
  epochId: z.string().min(1),
  year: z.number().int(),
  mapSheetId: z.string().min(1).optional(),
  sourceId: z.string().min(1),
  label: z.string().min(1),
  coverageKind: CoverageKindSchema,
  geometry: z.discriminatedUnion("type", [GeoJSONPolygonSchema, GeoJSONMultiPolygonSchema]),
  areaM2: z.number().finite().positive().optional(),
  notes: z.string().optional(),
});

export const GhostEarthDatasetSchema: z.ZodType<GhostEarthDataset> = z.object({
  schemaVersion: z.string().min(1),
  generatedAt: z.string().datetime({ offset: true }),
  city: CityModuleSchema,
  sources: z.array(SourceRecordSchema),
  epochs: z.array(EpochDefinitionSchema),
  mapSheets: z.array(HistoricalMapSheetSchema),
  places: z.array(PlaceSchema),
  structures: z.array(StructureSchema),
  organizations: z.array(OrganizationSchema),
  occupancies: z.array(OccupancySchema),
  observations: z.array(ObservationSchema),
  events: z.array(HistoricalEventSchema),
  claims: z.array(HistoricalClaimSchema),
  edges: z.array(GraphEdgeSchema),
  photographs: z.array(ArchivalPhotographSchema),
  infrastructure: z.array(HistoricalInfrastructureSchema),
  coveragePolygons: z.array(CoveragePolygonSchema),
});

// ---------------------------------------------------------------------------
// Referential, Geometric & Scientific Integrity Validator
// ---------------------------------------------------------------------------

export interface ValidationIssue {
  code: string;
  path: string;
  message: string;
  entityId?: string;
}

export interface ValidateDatasetOptions {
  /** Allow reviewStatus === 'rejected' records in a published bundle (default false). */
  allowRejectedInPublished?: boolean;
  /** Optional margin in degrees around city.bbox for coordinate containment checks (default 0). */
  bboxMarginDegrees?: number;
}

export interface DatasetValidationMetrics {
  sourceCount: number;
  epochCount: number;
  mapSheetCount: number;
  placeCount: number;
  structureCount: number;
  organizationCount: number;
  occupancyCount: number;
  observationCount: number;
  eventCount: number;
  claimCount: number;
  claimsWithEvidenceCrop: number;
  edgeCount: number;
  photographCount: number;
  geolocatedPhotographCount: number;
  infrastructureCount: number;
  coveragePolygonCount: number;
  totalFootprintObservations: number;
  structuresByStatus: Record<StructureStatus, number>;
}

export interface DatasetValidationResult {
  valid: boolean;
  dataset?: GhostEarthDataset;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  metrics: DatasetValidationMetrics;
}

function emptyMetrics(): DatasetValidationMetrics {
  return {
    sourceCount: 0,
    epochCount: 0,
    mapSheetCount: 0,
    placeCount: 0,
    structureCount: 0,
    organizationCount: 0,
    occupancyCount: 0,
    observationCount: 0,
    eventCount: 0,
    claimCount: 0,
    claimsWithEvidenceCrop: 0,
    edgeCount: 0,
    photographCount: 0,
    geolocatedPhotographCount: 0,
    infrastructureCount: 0,
    coveragePolygonCount: 0,
    totalFootprintObservations: 0,
    structuresByStatus: {
      vanished: 0,
      surviving: 0,
      altered: 0,
      unresolved: 0,
    },
  };
}

function computeMetrics(dataset: GhostEarthDataset): DatasetValidationMetrics {
  const structuresByStatus: Record<StructureStatus, number> = {
    vanished: 0,
    surviving: 0,
    altered: 0,
    unresolved: 0,
  };
  let totalFootprintObservations = 0;
  for (const s of dataset.structures) {
    structuresByStatus[s.status] += 1;
    totalFootprintObservations += s.footprintObservations.length;
  }

  return {
    sourceCount: dataset.sources.length,
    epochCount: dataset.epochs.length,
    mapSheetCount: dataset.mapSheets.length,
    placeCount: dataset.places.length,
    structureCount: dataset.structures.length,
    organizationCount: dataset.organizations.length,
    occupancyCount: dataset.occupancies.length,
    observationCount: dataset.observations.length,
    eventCount: dataset.events.length,
    claimCount: dataset.claims.length,
    claimsWithEvidenceCrop: dataset.claims.filter((c) => Boolean(c.evidenceRegion)).length,
    edgeCount: dataset.edges.length,
    photographCount: dataset.photographs.length,
    geolocatedPhotographCount: dataset.photographs.filter((p) => p.cameraLocation !== null).length,
    infrastructureCount: dataset.infrastructure.length,
    coveragePolygonCount: dataset.coveragePolygons.length,
    totalFootprintObservations,
    structuresByStatus,
  };
}

function isWithinBBox(coord: LonLat, bbox: BBox, marginDeg: number): boolean {
  const [lon, lat] = coord;
  const [minLon, minLat, maxLon, maxLat] = bbox;
  return (
    lon >= minLon - marginDeg &&
    lon <= maxLon + marginDeg &&
    lat >= minLat - marginDeg &&
    lat <= maxLat + marginDeg
  );
}

function ringSignedAreaDeg2(ring: readonly LonLat[]): number {
  let area = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const p1 = ring[i]!;
    const p2 = ring[i + 1]!;
    area += p1[0] * p2[1] - p2[0] * p1[1];
  }
  return area / 2;
}

function validatePolygonRings(
  polygon: GeoJSONPolygon,
  path: string,
  entityId: string,
  bbox: BBox,
  marginDeg: number,
  errors: ValidationIssue[],
): void {
  for (let r = 0; r < polygon.coordinates.length; r++) {
    const ring = polygon.coordinates[r]!;
    if (!isClosedLinearRing(ring)) {
      errors.push({
        code: "UNCLOSED_POLYGON_RING",
        path: `${path}.coordinates[${r}]`,
        entityId,
        message: `Polygon ring ${r} must have at least 4 coordinates with identical first and last vertices.`,
      });
      continue;
    }
    if (Math.abs(ringSignedAreaDeg2(ring)) === 0) {
      errors.push({
        code: "DEGENERATE_POLYGON",
        path: `${path}.coordinates[${r}]`,
        entityId,
        message: `Polygon ring ${r} has zero area.`,
      });
    }
    for (let i = 0; i < ring.length; i++) {
      const coord = ring[i]!;
      if (!isWithinBBox(coord, bbox, marginDeg)) {
        errors.push({
          code: "COORDINATE_OUT_OF_BBOX",
          path: `${path}.coordinates[${r}][${i}]`,
          entityId,
          message: `Coordinate [${coord[0]}, ${coord[1]}] falls outside city bounding box [${bbox.join(", ")}].`,
        });
        break;
      }
    }
  }
}

function validateGeometry(
  geometry: GeoJSONGeometry,
  path: string,
  entityId: string,
  bbox: BBox,
  marginDeg: number,
  errors: ValidationIssue[],
): void {
  switch (geometry.type) {
    case "Point": {
      if (!isWithinBBox(geometry.coordinates, bbox, marginDeg)) {
        errors.push({
          code: "COORDINATE_OUT_OF_BBOX",
          path: `${path}.coordinates`,
          entityId,
          message: `Point [${geometry.coordinates[0]}, ${geometry.coordinates[1]}] falls outside city bounding box.`,
        });
      }
      break;
    }
    case "LineString": {
      for (let i = 0; i < geometry.coordinates.length; i++) {
        const coord = geometry.coordinates[i]!;
        if (!isWithinBBox(coord, bbox, marginDeg)) {
          errors.push({
            code: "COORDINATE_OUT_OF_BBOX",
            path: `${path}.coordinates[${i}]`,
            entityId,
            message: `LineString coordinate [${coord[0]}, ${coord[1]}] falls outside city bounding box.`,
          });
          break;
        }
      }
      break;
    }
    case "Polygon": {
      validatePolygonRings(geometry, path, entityId, bbox, marginDeg, errors);
      break;
    }
    case "MultiPolygon": {
      for (let p = 0; p < geometry.coordinates.length; p++) {
        validatePolygonRings(
          { type: "Polygon", coordinates: geometry.coordinates[p]! },
          `${path}.coordinates[${p}]`,
          entityId,
          bbox,
          marginDeg,
          errors,
        );
      }
      break;
    }
  }
}

function validateTemporalBounds(
  tb: TemporalBounds,
  path: string,
  entityId: string,
  errors: ValidationIssue[],
): void {
  if (tb.earliestKnown !== null && tb.latestKnown !== null && tb.earliestKnown > tb.latestKnown) {
    errors.push({
      code: "INVALID_TEMPORAL_BOUNDS",
      path,
      entityId,
      message: `earliestKnown (${tb.earliestKnown}) exceeds latestKnown (${tb.latestKnown}).`,
    });
  }
  if (
    tb.earliestPossibleConstruction !== null &&
    tb.latestPossibleConstruction !== null &&
    tb.earliestPossibleConstruction > tb.latestPossibleConstruction
  ) {
    errors.push({
      code: "INVALID_TEMPORAL_BOUNDS",
      path,
      entityId,
      message: `earliestPossibleConstruction (${tb.earliestPossibleConstruction}) exceeds latestPossibleConstruction (${tb.latestPossibleConstruction}).`,
    });
  }
  if (
    tb.earliestPossibleDemolition !== null &&
    tb.latestPossibleDemolition !== null &&
    tb.earliestPossibleDemolition > tb.latestPossibleDemolition
  ) {
    errors.push({
      code: "INVALID_TEMPORAL_BOUNDS",
      path,
      entityId,
      message: `earliestPossibleDemolition (${tb.earliestPossibleDemolition}) exceeds latestPossibleDemolition (${tb.latestPossibleDemolition}).`,
    });
  }
  if (
    tb.latestPossibleConstruction !== null &&
    tb.earliestPossibleDemolition !== null &&
    tb.latestPossibleConstruction > tb.earliestPossibleDemolition
  ) {
    errors.push({
      code: "INVALID_TEMPORAL_BOUNDS",
      path,
      entityId,
      message: `latestPossibleConstruction (${tb.latestPossibleConstruction}) exceeds earliestPossibleDemolition (${tb.earliestPossibleDemolition}).`,
    });
  }
}

function collectUniqueIds<T extends { id: string }>(
  items: readonly T[],
  collectionName: string,
  errors: ValidationIssue[],
): Set<string> {
  const ids = new Set<string>();
  items.forEach((item, index) => {
    if (ids.has(item.id)) {
      errors.push({
        code: "DUPLICATE_ID",
        path: `${collectionName}[${index}].id`,
        entityId: item.id,
        message: `Duplicate id '${item.id}' in ${collectionName}.`,
      });
    }
    ids.add(item.id);
  });
  return ids;
}

function checkReviewStatus(
  status: ReviewStatus | undefined,
  path: string,
  entityId: string,
  allowRejected: boolean,
  errors: ValidationIssue[],
): void {
  if (!allowRejected && status === "rejected") {
    errors.push({
      code: "REJECTED_IN_PUBLISHED",
      path,
      entityId,
      message: `Record '${entityId}' has reviewStatus='rejected' and must not appear in a published dataset.`,
    });
  }
}

/**
 * Validates raw JSON against the Ghost Earth Zod schema AND verifies full
 * referential integrity, WGS84 polygon ring closure, city bbox containment,
 * temporal consistency, map-sheet pixel crop bounds, and publication review status.
 */
export function validateDataset(
  raw: unknown,
  options: ValidateDatasetOptions = {},
): DatasetValidationResult {
  const allowRejected = options.allowRejectedInPublished ?? false;
  const marginDeg = options.bboxMarginDegrees ?? 0;

  const parsed = GhostEarthDatasetSchema.safeParse(raw);
  if (!parsed.success) {
    const errors: ValidationIssue[] = parsed.error.issues.map((issue) => ({
      code: "SCHEMA_VALIDATION_ERROR",
      path: issue.path.join("."),
      message: issue.message,
    }));
    return {
      valid: false,
      errors,
      warnings: [],
      metrics: emptyMetrics(),
    };
  }

  const dataset = parsed.data;
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const bbox = dataset.city.bbox;

  // 1. Validate city centroid within bbox
  if (!isWithinBBox(dataset.city.centroid, bbox, marginDeg)) {
    errors.push({
      code: "COORDINATE_OUT_OF_BBOX",
      path: "city.centroid",
      entityId: dataset.city.id,
      message: `City centroid [${dataset.city.centroid[0]}, ${dataset.city.centroid[1]}] falls outside city.bbox.`,
    });
  }

  // 2. Collect unique ID sets
  const sourceIds = collectUniqueIds(dataset.sources, "sources", errors);
  const epochIds = collectUniqueIds(dataset.epochs, "epochs", errors);
  const sheetIds = collectUniqueIds(dataset.mapSheets, "mapSheets", errors);
  const placeIds = collectUniqueIds(dataset.places, "places", errors);
  const structureIds = collectUniqueIds(dataset.structures, "structures", errors);
  const orgIds = collectUniqueIds(dataset.organizations, "organizations", errors);
  const occupancyIds = collectUniqueIds(dataset.occupancies, "occupancies", errors);
  const observationIds = collectUniqueIds(dataset.observations, "observations", errors);
  const eventIds = collectUniqueIds(dataset.events, "events", errors);
  collectUniqueIds(dataset.claims, "claims", errors);
  collectUniqueIds(dataset.edges, "edges", errors);
  const photoIds = collectUniqueIds(dataset.photographs, "photographs", errors);
  const infraIds = collectUniqueIds(dataset.infrastructure, "infrastructure", errors);
  const coverageIds = collectUniqueIds(dataset.coveragePolygons, "coveragePolygons", errors);

  const sheetById = new Map(dataset.mapSheets.map((s) => [s.id, s]));

  // All valid graph node IDs (entities + sources + epochs + sheets + photos + city)
  const allNodeIds = new Set<string>([
    dataset.city.id,
    ...sourceIds,
    ...epochIds,
    ...sheetIds,
    ...placeIds,
    ...structureIds,
    ...orgIds,
    ...occupancyIds,
    ...observationIds,
    ...eventIds,
    ...photoIds,
    ...infraIds,
  ]);

  const checkSourceRefs = (
    refs: readonly string[],
    path: string,
    entityId: string,
    requireAtLeastOne: boolean,
  ): void => {
    if (requireAtLeastOne && refs.length === 0) {
      errors.push({
        code: "MISSING_SOURCE_REF",
        path,
        entityId,
        message: `Entity '${entityId}' must reference at least one valid sourceId.`,
      });
    }
    for (const sid of refs) {
      if (!sourceIds.has(sid)) {
        errors.push({
          code: "DANGLING_SOURCE_REF",
          path,
          entityId,
          message: `Unknown sourceId '${sid}' referenced by '${entityId}'.`,
        });
      }
    }
  };

  const checkCropBox = (
    sheetId: string,
    crop: { x: number; y: number; width: number; height: number },
    path: string,
    entityId: string,
  ): void => {
    const sheet = sheetById.get(sheetId);
    if (!sheet) {
      errors.push({
        code: "DANGLING_SHEET_REF",
        path,
        entityId,
        message: `Unknown mapSheet '${sheetId}' referenced by '${entityId}'.`,
      });
      return;
    }
    if (crop.x + crop.width > sheet.imageWidthPx || crop.y + crop.height > sheet.imageHeightPx) {
      errors.push({
        code: "CROP_OUT_OF_BOUNDS",
        path,
        entityId,
        message: `Pixel crop (${crop.x},${crop.y},${crop.width}x${crop.height}) exceeds mapSheet '${sheetId}' dimensions (${sheet.imageWidthPx}x${sheet.imageHeightPx}).`,
      });
    }
  };

  // 3. Validate city streetRenameNotes source refs
  dataset.city.streetRenameNotes?.forEach((note, idx) => {
    if (note.sourceId && !sourceIds.has(note.sourceId)) {
      errors.push({
        code: "DANGLING_SOURCE_REF",
        path: `city.streetRenameNotes[${idx}].sourceId`,
        entityId: dataset.city.id,
        message: `Unknown sourceId '${note.sourceId}' in streetRenameNotes.`,
      });
    }
  });

  // 4. Epochs
  dataset.epochs.forEach((epoch, idx) => {
    checkSourceRefs(epoch.primarySourceIds, `epochs[${idx}].primarySourceIds`, epoch.id, true);
    for (const sid of epoch.mapSheetIds) {
      if (!sheetIds.has(sid)) {
        errors.push({
          code: "DANGLING_SHEET_REF",
          path: `epochs[${idx}].mapSheetIds`,
          entityId: epoch.id,
          message: `Epoch '${epoch.id}' references unknown mapSheet '${sid}'.`,
        });
      }
    }
    for (const cid of epoch.coveragePolygonIds) {
      if (!coverageIds.has(cid)) {
        errors.push({
          code: "DANGLING_COVERAGE_REF",
          path: `epochs[${idx}].coveragePolygonIds`,
          entityId: epoch.id,
          message: `Epoch '${epoch.id}' references unknown coveragePolygon '${cid}'.`,
        });
      }
    }
  });

  // 5. Map Sheets
  dataset.mapSheets.forEach((sheet, idx) => {
    checkReviewStatus(sheet.reviewStatus, `mapSheets[${idx}].reviewStatus`, sheet.id, allowRejected, errors);
    checkSourceRefs([sheet.sourceId], `mapSheets[${idx}].sourceId`, sheet.id, true);
    if (!epochIds.has(sheet.epochId)) {
      errors.push({
        code: "DANGLING_EPOCH_REF",
        path: `mapSheets[${idx}].epochId`,
        entityId: sheet.id,
        message: `MapSheet '${sheet.id}' references unknown epoch '${sheet.epochId}'.`,
      });
    }
    if (sheet.coveragePolygon) {
      validatePolygonRings(sheet.coveragePolygon, `mapSheets[${idx}].coveragePolygon`, sheet.id, bbox, marginDeg, errors);
    }
    sheet.georef.controlPoints.forEach((gcp, gIdx) => {
      if (!isWithinBBox([gcp.lon, gcp.lat], bbox, marginDeg)) {
        errors.push({
          code: "COORDINATE_OUT_OF_BBOX",
          path: `mapSheets[${idx}].georef.controlPoints[${gIdx}]`,
          entityId: sheet.id,
          message: `Control point '${gcp.id}' falls outside city bounding box.`,
        });
      }
    });
  });

  // 6. Places
  dataset.places.forEach((place, idx) => {
    checkReviewStatus(place.reviewStatus, `places[${idx}].reviewStatus`, place.id, allowRejected, errors);
    checkSourceRefs(place.sourceIds, `places[${idx}].sourceIds`, place.id, place.reviewStatus !== "rejected");
    validateGeometry(place.geometry, `places[${idx}].geometry`, place.id, bbox, marginDeg, errors);
    if (!isWithinBBox(place.centroid, bbox, marginDeg)) {
      errors.push({
        code: "COORDINATE_OUT_OF_BBOX",
        path: `places[${idx}].centroid`,
        entityId: place.id,
        message: `Place centroid [${place.centroid[0]}, ${place.centroid[1]}] falls outside city bounding box.`,
      });
    }
    validateTemporalBounds(place.temporalBounds, `places[${idx}].temporalBounds`, place.id, errors);
    place.historicalAddresses.forEach((addr, aIdx) => {
      if (addr.sourceId && !sourceIds.has(addr.sourceId)) {
        errors.push({
          code: "DANGLING_SOURCE_REF",
          path: `places[${idx}].historicalAddresses[${aIdx}].sourceId`,
          entityId: place.id,
          message: `Unknown sourceId '${addr.sourceId}' on historical address.`,
        });
      }
    });
  });

  // 7. Structures
  dataset.structures.forEach((structure, idx) => {
    checkReviewStatus(structure.reviewStatus, `structures[${idx}].reviewStatus`, structure.id, allowRejected, errors);
    checkSourceRefs(
      structure.sourceIds,
      `structures[${idx}].sourceIds`,
      structure.id,
      structure.reviewStatus !== "rejected",
    );
    if (!placeIds.has(structure.placeId)) {
      errors.push({
        code: "DANGLING_PLACE_REF",
        path: `structures[${idx}].placeId`,
        entityId: structure.id,
        message: `Structure '${structure.id}' references unknown placeId '${structure.placeId}'.`,
      });
    }
    validatePolygonRings(structure.geometry, `structures[${idx}].geometry`, structure.id, bbox, marginDeg, errors);
    if (!isWithinBBox(structure.centroid, bbox, marginDeg)) {
      errors.push({
        code: "COORDINATE_OUT_OF_BBOX",
        path: `structures[${idx}].centroid`,
        entityId: structure.id,
        message: `Structure centroid [${structure.centroid[0]}, ${structure.centroid[1]}] falls outside city bounding box.`,
      });
    }
    validateTemporalBounds(structure.temporalBounds, `structures[${idx}].temporalBounds`, structure.id, errors);

    structure.footprintObservations.forEach((fo, fIdx) => {
      if (!observationIds.has(fo.observationId)) {
        errors.push({
          code: "DANGLING_OBSERVATION_REF",
          path: `structures[${idx}].footprintObservations[${fIdx}].observationId`,
          entityId: structure.id,
          message: `Unknown observationId '${fo.observationId}' on structure '${structure.id}'.`,
        });
      }
      if (!epochIds.has(fo.epochId)) {
        errors.push({
          code: "DANGLING_EPOCH_REF",
          path: `structures[${idx}].footprintObservations[${fIdx}].epochId`,
          entityId: structure.id,
          message: `Unknown epochId '${fo.epochId}' on footprint observation.`,
        });
      }
      checkSourceRefs(
        [fo.sourceId],
        `structures[${idx}].footprintObservations[${fIdx}].sourceId`,
        structure.id,
        true,
      );
      validatePolygonRings(
        fo.geometry,
        `structures[${idx}].footprintObservations[${fIdx}].geometry`,
        structure.id,
        bbox,
        marginDeg,
        errors,
      );
    });
  });

  // 8. Organizations
  dataset.organizations.forEach((org, idx) => {
    checkReviewStatus(org.reviewStatus, `organizations[${idx}].reviewStatus`, org.id, allowRejected, errors);
    checkSourceRefs(org.sourceIds, `organizations[${idx}].sourceIds`, org.id, org.reviewStatus !== "rejected");
    validateTemporalBounds(org.temporalBounds, `organizations[${idx}].temporalBounds`, org.id, errors);
  });

  // 9. Occupancies
  dataset.occupancies.forEach((occ, idx) => {
    checkReviewStatus(occ.reviewStatus, `occupancies[${idx}].reviewStatus`, occ.id, allowRejected, errors);
    checkSourceRefs(occ.sourceIds, `occupancies[${idx}].sourceIds`, occ.id, occ.reviewStatus !== "rejected");
    if (!orgIds.has(occ.organizationId)) {
      errors.push({
        code: "DANGLING_ORGANIZATION_REF",
        path: `occupancies[${idx}].organizationId`,
        entityId: occ.id,
        message: `Occupancy '${occ.id}' references unknown organizationId '${occ.organizationId}'.`,
      });
    }
    if (!placeIds.has(occ.placeId)) {
      errors.push({
        code: "DANGLING_PLACE_REF",
        path: `occupancies[${idx}].placeId`,
        entityId: occ.id,
        message: `Occupancy '${occ.id}' references unknown placeId '${occ.placeId}'.`,
      });
    }
    if (occ.structureId && !structureIds.has(occ.structureId)) {
      errors.push({
        code: "DANGLING_STRUCTURE_REF",
        path: `occupancies[${idx}].structureId`,
        entityId: occ.id,
        message: `Occupancy '${occ.id}' references unknown structureId '${occ.structureId}'.`,
      });
    }
    validateTemporalBounds(occ.temporalBounds, `occupancies[${idx}].temporalBounds`, occ.id, errors);
  });

  // 10. Observations
  dataset.observations.forEach((obs, idx) => {
    checkReviewStatus(obs.reviewStatus, `observations[${idx}].reviewStatus`, obs.id, allowRejected, errors);
    checkSourceRefs([obs.sourceId], `observations[${idx}].sourceId`, obs.id, true);
    checkSourceRefs([obs.evidenceRef.sourceId], `observations[${idx}].evidenceRef.sourceId`, obs.id, true);
    if (!epochIds.has(obs.epochId)) {
      errors.push({
        code: "DANGLING_EPOCH_REF",
        path: `observations[${idx}].epochId`,
        entityId: obs.id,
        message: `Observation '${obs.id}' references unknown epochId '${obs.epochId}'.`,
      });
    }
    if (!allNodeIds.has(obs.entityId)) {
      errors.push({
        code: "DANGLING_ENTITY_REF",
        path: `observations[${idx}].entityId`,
        entityId: obs.id,
        message: `Observation '${obs.id}' references unknown entityId '${obs.entityId}'.`,
      });
    }
    if (obs.geometryType !== obs.geometry.type) {
      errors.push({
        code: "GEOMETRY_TYPE_MISMATCH",
        path: `observations[${idx}].geometryType`,
        entityId: obs.id,
        message: `Observation geometryType '${obs.geometryType}' does not match geometry.type '${obs.geometry.type}'.`,
      });
    }
    validateGeometry(obs.geometry, `observations[${idx}].geometry`, obs.id, bbox, marginDeg, errors);
    if (obs.evidenceRef.sheetId) {
      if (obs.evidenceRef.cropBox) {
        checkCropBox(
          obs.evidenceRef.sheetId,
          obs.evidenceRef.cropBox,
          `observations[${idx}].evidenceRef.cropBox`,
          obs.id,
        );
      } else if (!sheetIds.has(obs.evidenceRef.sheetId)) {
        errors.push({
          code: "DANGLING_SHEET_REF",
          path: `observations[${idx}].evidenceRef.sheetId`,
          entityId: obs.id,
          message: `Unknown mapSheet '${obs.evidenceRef.sheetId}' in observation evidenceRef.`,
        });
      }
    }
  });

  // 11. Events
  dataset.events.forEach((evt, idx) => {
    checkReviewStatus(evt.reviewStatus, `events[${idx}].reviewStatus`, evt.id, allowRejected, errors);
    checkSourceRefs(evt.sourceIds, `events[${idx}].sourceIds`, evt.id, evt.reviewStatus !== "rejected");
    for (const pid of evt.placeIds) {
      if (!placeIds.has(pid)) {
        errors.push({
          code: "DANGLING_PLACE_REF",
          path: `events[${idx}].placeIds`,
          entityId: evt.id,
          message: `Event '${evt.id}' references unknown placeId '${pid}'.`,
        });
      }
    }
    for (const sid of evt.structureIds) {
      if (!structureIds.has(sid)) {
        errors.push({
          code: "DANGLING_STRUCTURE_REF",
          path: `events[${idx}].structureIds`,
          entityId: evt.id,
          message: `Event '${evt.id}' references unknown structureId '${sid}'.`,
        });
      }
    }
    evt.organizationIds?.forEach((oid) => {
      if (!orgIds.has(oid)) {
        errors.push({
          code: "DANGLING_ORGANIZATION_REF",
          path: `events[${idx}].organizationIds`,
          entityId: evt.id,
          message: `Event '${evt.id}' references unknown organizationId '${oid}'.`,
        });
      }
    });
    if (evt.geometry) {
      validateGeometry(evt.geometry, `events[${idx}].geometry`, evt.id, bbox, marginDeg, errors);
    }
    validateTemporalBounds(evt.temporalBounds, `events[${idx}].temporalBounds`, evt.id, errors);
  });

  // 12. Claims
  dataset.claims.forEach((claim, idx) => {
    checkReviewStatus(claim.reviewStatus, `claims[${idx}].reviewStatus`, claim.id, allowRejected, errors);
    checkSourceRefs(claim.sourceIds, `claims[${idx}].sourceIds`, claim.id, true);
    if (!allNodeIds.has(claim.subjectEntityId)) {
      errors.push({
        code: "DANGLING_ENTITY_REF",
        path: `claims[${idx}].subjectEntityId`,
        entityId: claim.id,
        message: `Claim '${claim.id}' references unknown subjectEntityId '${claim.subjectEntityId}'.`,
      });
    }
    if (claim.evidenceRegion) {
      checkCropBox(
        claim.evidenceRegion.sheetId,
        claim.evidenceRegion,
        `claims[${idx}].evidenceRegion`,
        claim.id,
      );
    }
    if (claim.reviewStatus === "conflicted" && !claim.conflictNote) {
      warnings.push({
        code: "MISSING_CONFLICT_NOTE",
        path: `claims[${idx}].conflictNote`,
        entityId: claim.id,
        message: `Conflicted claim '${claim.id}' has no conflictNote explaining the archival discrepancy.`,
      });
    }
  });

  // 13. Graph Edges
  dataset.edges.forEach((edge, idx) => {
    checkSourceRefs(edge.sourceIds, `edges[${idx}].sourceIds`, edge.id, true);
    if (!allNodeIds.has(edge.fromId)) {
      errors.push({
        code: "DANGLING_EDGE_SOURCE",
        path: `edges[${idx}].fromId`,
        entityId: edge.id,
        message: `GraphEdge '${edge.id}' fromId '${edge.fromId}' does not exist.`,
      });
    }
    if (!allNodeIds.has(edge.toId)) {
      errors.push({
        code: "DANGLING_EDGE_TARGET",
        path: `edges[${idx}].toId`,
        entityId: edge.id,
        message: `GraphEdge '${edge.id}' toId '${edge.toId}' does not exist.`,
      });
    }
    if (edge.temporalBounds) {
      validateTemporalBounds(edge.temporalBounds, `edges[${idx}].temporalBounds`, edge.id, errors);
    }
  });

  // 14. Archival Photographs
  dataset.photographs.forEach((photo, idx) => {
    checkReviewStatus(photo.reviewStatus, `photographs[${idx}].reviewStatus`, photo.id, allowRejected, errors);
    checkSourceRefs([photo.sourceId], `photographs[${idx}].sourceId`, photo.id, true);
    if (photo.cameraLocation && !isWithinBBox(photo.cameraLocation, bbox, marginDeg)) {
      errors.push({
        code: "COORDINATE_OUT_OF_BBOX",
        path: `photographs[${idx}].cameraLocation`,
        entityId: photo.id,
        message: `Photograph '${photo.id}' cameraLocation falls outside city bounding box.`,
      });
    }
    for (const eid of photo.relatedEntityIds) {
      if (!allNodeIds.has(eid)) {
        errors.push({
          code: "DANGLING_ENTITY_REF",
          path: `photographs[${idx}].relatedEntityIds`,
          entityId: photo.id,
          message: `Photograph '${photo.id}' references unknown relatedEntityId '${eid}'.`,
        });
      }
    }
  });

  // 15. Historical Infrastructure
  dataset.infrastructure.forEach((infra, idx) => {
    checkReviewStatus(infra.reviewStatus, `infrastructure[${idx}].reviewStatus`, infra.id, allowRejected, errors);
    checkSourceRefs(infra.sourceIds, `infrastructure[${idx}].sourceIds`, infra.id, infra.reviewStatus !== "rejected");
    validateGeometry(infra.geometry, `infrastructure[${idx}].geometry`, infra.id, bbox, marginDeg, errors);
    validateTemporalBounds(infra.temporalBounds, `infrastructure[${idx}].temporalBounds`, infra.id, errors);
    infra.relatedPlaceIds?.forEach((pid) => {
      if (!placeIds.has(pid)) {
        errors.push({
          code: "DANGLING_PLACE_REF",
          path: `infrastructure[${idx}].relatedPlaceIds`,
          entityId: infra.id,
          message: `Infrastructure '${infra.id}' references unknown placeId '${pid}'.`,
        });
      }
    });
  });

  // 16. Coverage Polygons
  dataset.coveragePolygons.forEach((cov, idx) => {
    checkSourceRefs([cov.sourceId], `coveragePolygons[${idx}].sourceId`, cov.id, true);
    if (!epochIds.has(cov.epochId)) {
      errors.push({
        code: "DANGLING_EPOCH_REF",
        path: `coveragePolygons[${idx}].epochId`,
        entityId: cov.id,
        message: `CoveragePolygon '${cov.id}' references unknown epochId '${cov.epochId}'.`,
      });
    }
    if (cov.mapSheetId && !sheetIds.has(cov.mapSheetId)) {
      errors.push({
        code: "DANGLING_SHEET_REF",
        path: `coveragePolygons[${idx}].mapSheetId`,
        entityId: cov.id,
        message: `CoveragePolygon '${cov.id}' references unknown mapSheetId '${cov.mapSheetId}'.`,
      });
    }
    validateGeometry(cov.geometry, `coveragePolygons[${idx}].geometry`, cov.id, bbox, marginDeg, errors);
  });

  const metrics = computeMetrics(dataset);
  return {
    valid: errors.length === 0,
    dataset: errors.length === 0 ? dataset : undefined,
    errors,
    warnings,
    metrics,
  };
}
