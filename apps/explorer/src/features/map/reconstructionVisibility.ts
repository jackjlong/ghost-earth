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
