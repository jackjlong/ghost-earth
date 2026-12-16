import { describe, expect, it } from "vitest";
import type { Structure } from "@ghost-earth/domain";
import { buildMapCalloutModel } from "../../apps/explorer/src/features/map/mapCallout";

const TEST_RING: [number, number][] = [
  [-96.8, 32.78],
  [-96.799, 32.78],
  [-96.799, 32.781],
  [-96.8, 32.781],
  [-96.8, 32.78],
];

function structure(overrides: Partial<Structure> = {}): Structure {
  return {
    id: "struct-test",
    placeId: "place-test",
    name: "Baker Hotel",
    status: "surviving",
    geometry: { type: "Polygon", coordinates: [TEST_RING] },
    centroid: [-96.7995, 32.7805],
    stories: 17,
    estimatedHeightMeters: 77.7,
    heightDerivationNote: "Documented architectural height of 77.7 m.",
    material: null,
    architecturalStyle: null,
    primaryUseCategory: "hotel",
    historicalUses: [],
    summary: "Test",
    temporalBounds: {
      kind: "exact",
      earliestKnown: 1925,
      latestKnown: null,
      earliestPossibleConstruction: null,
      latestPossibleConstruction: null,
      earliestPossibleDemolition: null,
      latestPossibleDemolition: null,
      displayLabel: "1925–present",
    },
    footprintObservations: [
      {
        observationId: "obs-1",
        epochId: "epoch-1930",
        year: 1930,
        geometry: { type: "Polygon", coordinates: [TEST_RING] },
        positionalUncertaintyMeters: 2,
        sourceId: "src-test",
      },
    ],
    confidence: {
      sourceReliability: "primary_institutional",
      spatialPrecision: "footprint_verified",
      temporalPrecision: "year_documented",
      interpretiveCertainty: "documented_single_source",
    },
    reviewStatus: "accepted",
    sourceIds: ["src-test"],
    ...overrides,
  };
}

describe("buildMapCalloutModel", () => {
  it("returns null when nothing is selected", () => {
    expect(buildMapCalloutModel(null, 1930)).toBeNull();
  });

  it("labels the selected structure with its name and year", () => {
    const model = buildMapCalloutModel(structure(), 1930);
    expect(model).not.toBeNull();
    expect(model!.name).toBe("Baker Hotel");
    expect(model!.year).toBe(1930);
    expect(model!.label).toBe("Baker Hotel · 1930");
    expect(model!.lon).toBe(-96.7995);
    expect(model!.lat).toBe(32.7805);
  });

  it("falls back to earliest known year when the selected year is outside the record", () => {
    const model = buildMapCalloutModel(structure(), 1892);
    expect(model!.year).toBe(1925);
    expect(model!.label).toBe("Baker Hotel · 1925");
  });

  it("does not invent a distance figure", () => {
    const model = buildMapCalloutModel(structure(), 1930);
    expect(model!.label).not.toMatch(/\d+\s*m\b/i);
    expect(model!.label).not.toMatch(/distance/i);
  });
});
