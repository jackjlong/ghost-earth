import { describe, expect, it } from "vitest";
import type {
  GhostEarthDataset,
  Observation,
  Structure,
  HistoricalMapSheet,
} from "@ghost-earth/domain";
import { buildPlaceInspectorModel } from "../../apps/explorer/src/features/investigation/placeInspectorModel";

const TEST_RING: [number, number][] = [
  [-96.8, 32.78],
  [-96.799, 32.78],
  [-96.799, 32.781],
  [-96.8, 32.781],
  [-96.8, 32.78],
];

function baseStructure(overrides: Partial<Structure> = {}): Structure {
  return {
    id: "struct-test",
    placeId: "place-test",
    name: "Test Building",
    alternateNames: [],
    status: "vanished",
    geometry: {
      type: "Polygon",
      coordinates: [TEST_RING],
    },
    centroid: [-96.7995, 32.7805],
    stories: 4,
    estimatedHeightMeters: 22,
    heightDerivationNote:
      "4 stories × schematic commercial estimate from 1905 Sanborn Sheet 107.",
    material: null,
    architecturalStyle: null,
    architect: null,
    primaryUseCategory: "commercial",
    historicalUses: [],
    summary: "Test structure for inspector model.",
    temporalBounds: {
      kind: "approx",
      earliestKnown: 1905,
      latestKnown: 1921,
      earliestPossibleConstruction: null,
      latestPossibleConstruction: null,
      earliestPossibleDemolition: null,
      latestPossibleDemolition: null,
      displayLabel: "1905–1921",
    },
    footprintObservations: [],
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

function baseDataset(structure: Structure): GhostEarthDataset {
  return {
    schemaVersion: "1.0.0",
    generatedAt: "2026-12-16T22:00:00Z",
    city: {
      id: "dallas-tx",
      name: "Dallas",
      region: "Texas",
      country: "United States",
      crs: "EPSG:4326",
      centroid: [-96.8, 32.78],
      bbox: [-96.86, 32.74, -96.75, 32.86],
      studyAreaDescription: "test",
      defaultYear: 1905,
    },
    sources: [
      {
        id: "src-test",
        title: "Test source",
        institution: "Test",
        sourceType: "sanborn_map",
        dateLabel: "1905",
        year: 1905,
        rights: "Public Domain",
        citation: "Test",
        reliability: "primary_institutional",
      },
    ],
    epochs: [],
    mapSheets: [],
    places: [],
    structures: [structure],
    organizations: [],
    occupancies: [],
    observations: [],
    events: [],
    claims: [],
    edges: [],
    photographs: [],
    infrastructure: [],
    coveragePolygons: [],
  };
}

describe("buildPlaceInspectorModel", () => {
  it("returns the structure name and documented honesty word", () => {
    const structure = baseStructure({
      estimatedHeightMeters: 77.7,
      heightDerivationNote:
        "Documented architectural height of 77.7 m from municipal records.",
    });
    const model = buildPlaceInspectorModel({
      dataset: baseDataset(structure),
      structure,
      activeYear: 1921,
      mode: "archive",
    });
    expect(model.name).toBe("Test Building");
    expect(model.honesty).toBe("documented");
    expect(model.note.toLowerCase()).toContain("documented architectural height");
  });

  it("falls back to a single evidence image when no before/after pair exists", () => {
    const structure = baseStructure({
      footprintObservations: [
        {
          observationId: "obs-only",
          epochId: "epoch-1905",
          year: 1905,
          geometry: {
            type: "Polygon",
            coordinates: [TEST_RING],
          },
          positionalUncertaintyMeters: 2,
          sourceId: "src-test",
        },
      ],
    });
    const dataset = baseDataset(structure);
    const observation: Observation = {
      id: "obs-only",
      entityId: structure.id,
      entityType: "structure",
      epochId: "epoch-1905",
      sourceId: "src-test",
      observationDate: "1905",
      observationYear: 1905,
      geometry: structure.geometry,
      geometryType: "Polygon",
      crs: "EPSG:4326",
      extractionMethod: "manual_digitization",
      georefVersion: "test",
      positionalUncertaintyMeters: 2,
      reviewStatus: "accepted",
      evidenceRef: { sourceId: "src-test", sheetId: "sheet-only" },
    };
    dataset.observations = [observation];
    const sheet: HistoricalMapSheet = {
      id: "sheet-only",
      sourceId: "src-test",
      epochId: "epoch-1905",
      year: 1905,
      title: "1905 Sanborn Sheet 107",
      imageUrl: "/imagery/maps/test.webp",
      imageWidthPx: 100,
      imageHeightPx: 100,
      bounds: [-96.81, 32.77, -96.79, 32.79],
      georef: {
        version: "test",
        method: "affine",
        crs: "EPSG:4326",
        controlPoints: [],
        rmsErrorMeters: null,
        estimatedUncertaintyMeters: 5,
      },
      reviewStatus: "accepted",
    };
    dataset.mapSheets = [sheet];

    const model = buildPlaceInspectorModel({
      dataset,
      structure,
      activeYear: 1905,
      mode: "archive",
    });

    expect(model.evidence.before).not.toBeNull();
    expect(model.evidence.before?.imageUrl).toBe("/imagery/maps/test.webp");
    expect(model.evidence.after).toBeNull();
    expect(model.evidence.pairNote).toMatch(/only one image/i);
  });

  it("marks Sanborn story-count notes as estimated", () => {
    const structure = baseStructure();
    const model = buildPlaceInspectorModel({
      dataset: baseDataset(structure),
      structure,
      activeYear: 1905,
      mode: "ghost",
    });
    expect(model.honesty).toBe("estimated");
  });
});
