import { describe, expect, it } from "vitest";
import { resolveReconstructionVisibility } from "../../apps/explorer/src/features/map/reconstructionVisibility";

describe("resolveReconstructionVisibility", () => {
  it("hides outlines and OFM building fill in reconstruction for historical years", () => {
    const v = resolveReconstructionVisibility({
      mode: "reconstruction",
      year: 1945,
      baselineYear: 2026,
      showGhostFootprints: true,
    });
    expect(v.showExtrusions).toBe(true);
    expect(v.showCityFabric).toBe(false);
    expect(v.showStructureOutlines).toBe(false);
    expect(v.showOfmBuildingFill).toBe(false);
    expect(v.showContemporaryContext).toBe(false);
  });

  it("enables illustrative city fabric only near the baseline year", () => {
    const v = resolveReconstructionVisibility({
      mode: "reconstruction",
      year: 2026,
      baselineYear: 2026,
      showGhostFootprints: false,
    });
    expect(v.showCityFabric).toBe(true);
    expect(v.showOfmBuildingFill).toBe(false);
  });

  it("keeps 2D footprints available outside reconstruction when ghost mode requests them", () => {
    const v = resolveReconstructionVisibility({
      mode: "ghost",
      year: 1945,
      baselineYear: 2026,
      showGhostFootprints: true,
    });
    expect(v.showExtrusions).toBe(false);
    expect(v.showStructureOutlines).toBe(true);
  });
});
