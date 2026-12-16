import { describe, expect, it } from "vitest";
import {
  GhostEarthDatasetSchema,
  validateDataset,
} from "@ghost-earth/data-schema";
import { createDallasFixture } from "./fixtures/dallas-fixture.js";

describe("@ghost-earth/data-schema", () => {
  it("validates a complete, referentially sound Dallas dataset and computes metrics", () => {
    const fixture = createDallasFixture();
    const parsed = GhostEarthDatasetSchema.safeParse(fixture);
    expect(parsed.success).toBe(true);

    const result = validateDataset(fixture);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.dataset?.city.id).toBe("dallas-tx");
    expect(result.metrics.sourceCount).toBe(6);
    expect(result.metrics.epochCount).toBe(4);
    expect(result.metrics.placeCount).toBe(5);
    expect(result.metrics.structureCount).toBe(7);
    expect(result.metrics.claimCount).toBe(4);
    expect(result.metrics.claimsWithEvidenceCrop).toBe(3);
    expect(result.metrics.structuresByStatus.vanished).toBe(4);
    expect(result.metrics.structuresByStatus.surviving).toBe(2);
    expect(result.metrics.structuresByStatus.altered).toBe(1);
  });

  it("rejects claims referencing unknown sourceIds", () => {
    const fixture = createDallasFixture();
    fixture.claims[0]!.sourceIds = ["src-does-not-exist"];

    const result = validateDataset(fixture);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "DANGLING_SOURCE_REF")).toBe(true);
  });

  it("rejects published places and structures missing source references", () => {
    const fixture = createDallasFixture();
    fixture.places[0]!.sourceIds = [];
    fixture.structures[0]!.sourceIds = [];

    const result = validateDataset(fixture);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "MISSING_SOURCE_REF")).toBe(true);
  });

  it("rejects unclosed polygon rings", () => {
    const fixture = createDallasFixture();
    // Remove closing vertex from Old Red Courthouse polygon
    fixture.structures[0]!.geometry.coordinates[0] =
      fixture.structures[0]!.geometry.coordinates[0]!.slice(0, 4);

    const result = validateDataset(fixture);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "UNCLOSED_POLYGON_RING")).toBe(true);
  });

  it("rejects flipped lat/lon coordinates or coordinates outside the configured city bbox", () => {
    const flipped = createDallasFixture();
    // Accidentally swapped [lat, lon] = [32.78, -96.80]
    flipped.places[0]!.centroid = [32.78, -96.8];
    const flippedRes = validateDataset(flipped);
    expect(flippedRes.valid).toBe(false);

    const outOfBbox = createDallasFixture();
    // Valid WGS84 (Austin, TX) but outside Dallas bbox
    outOfBbox.places[0]!.centroid = [-97.7431, 30.2672];
    const outRes = validateDataset(outOfBbox);
    expect(outRes.valid).toBe(false);
    expect(outRes.errors.some((e) => e.code === "COORDINATE_OUT_OF_BBOX")).toBe(true);
  });

  it("rejects records with reviewStatus='rejected' in published view unless explicitly allowed", () => {
    const fixture = createDallasFixture();
    fixture.structures[2]!.reviewStatus = "rejected";

    const strictResult = validateDataset(fixture);
    expect(strictResult.valid).toBe(false);
    expect(strictResult.errors.some((e) => e.code === "REJECTED_IN_PUBLISHED")).toBe(true);

    const allowedResult = validateDataset(fixture, { allowRejectedInPublished: true });
    expect(allowedResult.valid).toBe(true);
  });

  it("rejects claims with pixel crop boxes exceeding originating map sheet image dimensions", () => {
    const fixture = createDallasFixture();
    fixture.claims[0]!.evidenceRegion = {
      sheetId: "sheet-1905-01", // 4800 x 3600
      x: 4700,
      y: 100,
      width: 300, // exceeds 4800!
      height: 200,
    };

    const result = validateDataset(fixture);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "CROP_OUT_OF_BOUNDS")).toBe(true);
  });

  it("rejects inverted temporal bounds where earliestKnown > latestKnown or construction > demolition", () => {
    const fixture = createDallasFixture();
    fixture.structures[2]!.temporalBounds.earliestKnown = 1930;
    fixture.structures[2]!.temporalBounds.latestKnown = 1920;

    const result = validateDataset(fixture);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "INVALID_TEMPORAL_BOUNDS")).toBe(true);
  });

  it("rejects dangling graph edges and duplicate entity IDs", () => {
    const fixture = createDallasFixture();
    fixture.edges.push({
      id: "edge-broken",
      type: "REPLACED_BY",
      fromId: "struct-oriental-hotel",
      toId: "nonexistent-entity",
      confidence: fixture.edges[0]!.confidence,
      sourceIds: ["src-sanborn-1905"],
    });
    fixture.places.push({ ...fixture.places[0]! }); // duplicate place ID

    const result = validateDataset(fixture);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "DANGLING_EDGE_TARGET")).toBe(true);
    expect(result.errors.some((e) => e.code === "DUPLICATE_ID")).toBe(true);
  });
});
