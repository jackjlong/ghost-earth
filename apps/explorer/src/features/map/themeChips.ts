import type { UrbanChangeClassification, UrbanChangeSummary } from "@ghost-earth/spatial-engine";

export interface ThemeChip {
  type: UrbanChangeClassification;
  label: string;
  count: number;
}

/** Canonical change types already defined by the spatial engine — never invent others. */
export const THEME_CHIP_ORDER: readonly UrbanChangeClassification[] = [
  "constructed",
  "demolished",
  "persisting",
  "expanded",
  "reduced",
  "use_changed",
  "unobserved",
] as const;

const THEME_CHIP_LABELS: Record<UrbanChangeClassification, string> = {
  constructed: "Constructed",
  demolished: "Demolished",
  persisting: "Persisting",
  expanded: "Expanded",
  reduced: "Reduced",
  use_changed: "Use changed",
  unobserved: "Unobserved",
};

function countForType(
  summary: UrbanChangeSummary,
  type: UrbanChangeClassification,
): number {
  switch (type) {
    case "constructed":
      return summary.constructed;
    case "demolished":
      return summary.demolished;
    case "persisting":
      return summary.persisting;
    case "expanded":
      return summary.expanded;
    case "reduced":
      return summary.reduced;
    case "use_changed":
      return summary.use_changed;
    case "unobserved":
      return summary.unobserved > 0 ? summary.unobserved : summary.unobservedCount;
    default:
      return 0;
  }
}

/**
 * Theme chips for urban-change filters.
 * Only types with features in the current year pair appear — zero-count types are hidden.
 */
export function buildThemeChips(
  summary: UrbanChangeSummary | null | undefined,
): ThemeChip[] {
  if (!summary) return [];

  const chips: ThemeChip[] = [];
  for (const type of THEME_CHIP_ORDER) {
    const count = countForType(summary, type);
    if (count <= 0) continue;
    chips.push({
      type,
      label: THEME_CHIP_LABELS[type],
      count,
    });
  }
  return chips;
}

/** Empty activeFilters = show all. Otherwise keep only listed classifications. */
export function featureMatchesThemeFilters(
  classification: string,
  activeFilters: readonly UrbanChangeClassification[],
): boolean {
  if (activeFilters.length === 0) return true;
  return activeFilters.includes(classification as UrbanChangeClassification);
}

/** Drop filters that no longer have a visible chip for the current year. */
export function pruneThemeFilters(
  activeFilters: readonly UrbanChangeClassification[],
  visibleTypes: readonly UrbanChangeClassification[],
): UrbanChangeClassification[] {
  const visible = new Set(visibleTypes);
  return activeFilters.filter((t) => visible.has(t));
}
