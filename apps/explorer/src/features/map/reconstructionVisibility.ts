export interface ReconstructionVisibilityInput {
  mode: "archive" | "split" | "ghost" | "reconstruction" | "change";
  year: number;
  baselineYear: number;
  showGhostFootprints: boolean;
}

export interface ReconstructionVisibility {
  showExtrusions: boolean;
  showCityFabric: boolean;
  showStructureOutlines: boolean;
  showOfmBuildingFill: boolean;
  showContemporaryContext: boolean;
}

/** Present-day baseline from epochs (`isBaseline`) or latest year; default 2026. */
export function resolveBaselineYear(
  epochs: readonly { year: number; isBaseline?: boolean }[],
): number {
  return (
    epochs.find((e) => e.isBaseline)?.year ??
    [...epochs].sort((a, b) => b.year - a.year)[0]?.year ??
    2026
  );
}

export function resolveReconstructionVisibility(
  input: ReconstructionVisibilityInput,
): ReconstructionVisibility {
  const isRecon = input.mode === "reconstruction";
  const isChange = input.mode === "change";
  const isGhost = input.mode === "ghost";
  const show2D =
    !isChange && !isRecon && (isGhost || input.showGhostFootprints);
  return {
    showExtrusions: isRecon,
    showCityFabric: isRecon && input.year >= input.baselineYear - 1,
    showStructureOutlines: show2D,
    showOfmBuildingFill: !isRecon,
    showContemporaryContext: !isRecon,
  };
}
