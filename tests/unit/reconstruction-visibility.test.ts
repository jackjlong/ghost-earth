import { describe, expect, it } from "vitest";
import {
  resolveBaselineYear,
  resolveReconstructionVisibility,
} from "../../apps/explorer/src/features/map/reconstructionVisibility";

/** Dallas-like epoch ladder: archival years + present baseline. */
const DALLAS_LIKE_EPOCHS = [
  { year: 1892 },
  { year: 1905 },
  { year: 1921 },
  { year: 1930 },
  { year: 1945 },
  { year: 1958 },
  { year: 2026, isBaseline: true },
] as const;

describe("resolveBaselineYear", () => {
  it("resolves Dallas-like epochs to the present baseline year", () => {
    expect(resolveBaselineYear(DALLAS_LIKE_EPOCHS)).toBe(2026);
  });

  it("falls back to the latest year when no epoch is marked baseline", () => {
    expect(resolveBaselineYear([{ year: 1905 }, { year: 1945 }, { year: 2026 }])).toBe(2026);
  });
});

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

  it("gates city fabric off at 1945 and on at 2026 for Dallas-like epochs", () => {
    const baselineYear = resolveBaselineYear(DALLAS_LIKE_EPOCHS);
    const historical = resolveReconstructionVisibility({
      mode: "reconstruction",
      year: 1945,
      baselineYear,
      showGhostFootprints: false,
    });
    const present = resolveReconstructionVisibility({
      mode: "reconstruction",
      year: 2026,
      baselineYear,
      showGhostFootprints: false,
    });
    expect(historical.showCityFabric).toBe(false);
    expect(present.showCityFabric).toBe(true);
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
