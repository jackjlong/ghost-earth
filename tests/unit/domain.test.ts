import { describe, expect, it } from "vitest";
import {
  GRAPH_EDGE_TYPES,
  INFRASTRUCTURE_TYPES,
  INTERPRETIVE_CERTAINTY_VALUES,
  REVIEW_STATUS_VALUES,
  SOURCE_RELIABILITY_VALUES,
  SPATIAL_PRECISION_VALUES,
  STRUCTURE_STATUS_VALUES,
  TEMPORAL_PRECISION_VALUES,
  formatConfidenceDimensionLabel,
  isClosedLinearRing,
  isValidWgs84LonLat,
  type ConfidenceProfile,
  type GhostEarthDataset,
  type GraphEdgeType,
  type ReviewStatus,
  type StructureStatus,
  type TemporalBounds,
} from "@ghost-earth/domain";

describe("@ghost-earth/domain", () => {
  it("exposes all four independent confidence dimensions with human-readable labels", () => {
    expect(SOURCE_RELIABILITY_VALUES).toEqual([
      "primary_institutional",
      "secondary_archival",
      "contemporary_survey",
    ]);
    expect(SPATIAL_PRECISION_VALUES).toEqual([
      "footprint_verified",
      "parcel_verified",
      "block_approximate",
      "corridor_approximate",
    ]);
    expect(TEMPORAL_PRECISION_VALUES).toEqual([
      "exact_date",
      "year_documented",
      "interval_bounded",
      "approximate",
    ]);
    expect(INTERPRETIVE_CERTAINTY_VALUES).toEqual([
      "corroborated",
      "documented_single_source",
      "inferred",
      "conflicted",
    ]);

    const profile: ConfidenceProfile = {
      sourceReliability: "primary_institutional",
      spatialPrecision: "footprint_verified",
      temporalPrecision: "year_documented",
      interpretiveCertainty: "corroborated",
    };
    expect(formatConfidenceDimensionLabel(profile.sourceReliability)).toBe("Primary Institutional");
    expect(formatConfidenceDimensionLabel(profile.spatialPrecision)).toBe("Footprint Verified");
    expect(formatConfidenceDimensionLabel(profile.temporalPrecision)).toBe("Year Documented");
    expect(formatConfidenceDimensionLabel(profile.interpretiveCertainty)).toBe("Corroborated");
  });

  it("exposes required review statuses, structure statuses, graph edge types, and infrastructure types", () => {
    const expectedReview: ReviewStatus[] = [
      "pending",
      "reviewed",
      "corroborated",
      "conflicted",
      "rejected",
    ];
    expect(REVIEW_STATUS_VALUES).toEqual(expectedReview);

    const expectedStructure: StructureStatus[] = [
      "vanished",
      "surviving",
      "altered",
      "unresolved",
    ];
    expect(STRUCTURE_STATUS_VALUES).toEqual(expectedStructure);

    const expectedEdges: GraphEdgeType[] = [
      "OCCUPIED_BY",
      "LOCATED_AT",
      "REPLACED_BY",
      "PRECEDED_BY",
      "DOCUMENTED_IN",
      "DERIVED_FROM",
      "SAME_ENTITY_AS",
      "ADJACENT_TO",
      "ALTERED_BY",
    ];
    expect(GRAPH_EDGE_TYPES).toEqual(expectedEdges);

    expect(INFRASTRUCTURE_TYPES).toContain("railway");
    expect(INFRASTRUCTURE_TYPES).toContain("streetcar");
    expect(INFRASTRUCTURE_TYPES).toContain("viaduct");
    expect(INFRASTRUCTURE_TYPES).toContain("river_channel");
  });

  it("validates WGS84 lon/lat coordinates and closed polygon rings", () => {
    expect(isValidWgs84LonLat([-96.8067, 32.7787])).toBe(true);
    expect(isValidWgs84LonLat([32.7787, -96.8067])).toBe(false); // lat cannot be -96.8
    expect(isValidWgs84LonLat([181, 32])).toBe(false);
    expect(isValidWgs84LonLat([Number.NaN, 32])).toBe(false);

    const closedRing: [number, number][] = [
      [-96.807, 32.778],
      [-96.806, 32.778],
      [-96.806, 32.779],
      [-96.807, 32.779],
      [-96.807, 32.778],
    ];
    const openRing: [number, number][] = [
      [-96.807, 32.778],
      [-96.806, 32.778],
      [-96.806, 32.779],
      [-96.807, 32.779],
    ];
    expect(isClosedLinearRing(closedRing)).toBe(true);
    expect(isClosedLinearRing(openRing)).toBe(false);
    expect(isClosedLinearRing(closedRing.slice(0, 3))).toBe(false);
  });

  it("separates valid historical time bounds from ISO recordTime in TemporalBounds", () => {
    const bounds: TemporalBounds = {
      kind: "approx",
      earliestKnown: 1888,
      latestKnown: 1921,
      earliestPossibleConstruction: 1885,
      latestPossibleConstruction: 1888,
      earliestPossibleDemolition: 1954,
      latestPossibleDemolition: 1958,
      displayLabel: "c. 1888 – demolished 1954–1958",
      recordTime: "2026-12-16T03:00:00Z",
    };
    expect(bounds.earliestKnown).toBe(1888);
    expect(bounds.recordTime).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    // Verify GhostEarthDataset type shape compiles cleanly
    const partialCheck: Pick<GhostEarthDataset, "schemaVersion"> = {
      schemaVersion: "1.0.0",
    };
    expect(partialCheck.schemaVersion).toBe("1.0.0");
  });
});
