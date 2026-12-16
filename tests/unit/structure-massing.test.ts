import { describe, expect, it } from "vitest";
import { classifyStructureMassing } from "../../apps/explorer/src/features/map/structureMassing";

describe("classifyStructureMassing", () => {
  it("marks archival footprints with story-count heights as estimated", () => {
    const result = classifyStructureMassing({
      estimatedHeightMeters: 22,
      heightDerivationNote:
        "4 stories × schematic commercial estimate from 1905 Sanborn Sheet 107.",
      sourceReliability: "primary_institutional",
    });
    expect(result.heightClass).toBe("estimated");
    expect(result.geometryClass).toBe("documented");
    expect(result.hasKnownHeight).toBe(true);
    expect(result.extrusionHeight).toBe(22);
  });

  it("marks measured archival heights as documented", () => {
    const result = classifyStructureMassing({
      estimatedHeightMeters: 77.7,
      heightDerivationNote:
        "Documented architectural height of 77.7 m (255 ft) from Dallas Municipal Archives & TSHA records.",
      sourceReliability: "primary_institutional",
    });
    expect(result.heightClass).toBe("documented");
    expect(result.geometryClass).toBe("documented");
  });

  it("marks illustrative notes even when a height value exists", () => {
    const result = classifyStructureMassing({
      estimatedHeightMeters: 12,
      heightDerivationNote:
        "Illustrative massing only — story count inferred from neighboring parcels, not this plate.",
      sourceReliability: "secondary_compiled",
    });
    expect(result.heightClass).toBe("illustrative");
    expect(result.geometryClass).toBe("illustrative");
  });

  it("uses a one-story schematic pad when no height is known", () => {
    const result = classifyStructureMassing({
      estimatedHeightMeters: null,
      heightDerivationNote: "Footprint traced from 1921 Sanborn Sheet 8; height not recorded.",
      sourceReliability: "primary_institutional",
    });
    expect(result.heightClass).toBe("unknown");
    expect(result.geometryClass).toBe("documented");
    expect(result.hasKnownHeight).toBe(false);
    expect(result.extrusionHeight).toBe(5.5);
  });

  it("treats contemporary survey fabric without a documented height note as illustrative", () => {
    const result = classifyStructureMassing({
      estimatedHeightMeters: 18,
      heightDerivationNote: "OSM building levels × 3.2 m typical floor-to-floor.",
      sourceReliability: "contemporary_survey",
    });
    expect(result.heightClass).toBe("illustrative");
    expect(result.geometryClass).toBe("illustrative");
  });
});
