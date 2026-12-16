import { describe, expect, it } from "vitest";
import type { UrbanChangeSummary } from "@ghost-earth/spatial-engine";
import {
  buildThemeChips,
  featureMatchesThemeFilters,
  pruneThemeFilters,
} from "../../apps/explorer/src/features/map/themeChips";

function summary(partial: Partial<UrbanChangeSummary>): UrbanChangeSummary {
  return {
    constructed: 0,
    demolished: 0,
    persisting: 0,
    expanded: 0,
    reduced: 0,
    use_changed: 0,
    unobserved: 0,
    comparableFootprintCount: 0,
    unobservedCount: 0,
    netBuiltAreaDeltaM2: 0,
    ...partial,
  };
}

describe("buildThemeChips", () => {
  it("returns no chips when there is no change summary", () => {
    expect(buildThemeChips(null)).toEqual([]);
  });

  it("only emits chips for change types that already have features — never invents types", () => {
    const chips = buildThemeChips(
      summary({
        demolished: 3,
        constructed: 2,
        persisting: 5,
        expanded: 0,
        reduced: 0,
        use_changed: 0,
        unobserved: 0,
      }),
    );

    expect(chips.map((c) => c.type)).toEqual([
      "constructed",
      "demolished",
      "persisting",
    ]);
    expect(chips.map((c) => c.type)).not.toContain("expanded");
    expect(chips.map((c) => c.type)).not.toContain("flooding");
    expect(chips.find((c) => c.type === "demolished")?.count).toBe(3);
  });

  it("hides a type when its count is zero for the current year pair", () => {
    const chips = buildThemeChips(
      summary({
        demolished: 1,
        constructed: 0,
        unobserved: 4,
        unobservedCount: 4,
      }),
    );
    expect(chips.map((c) => c.type)).toEqual(["demolished", "unobserved"]);
  });

  it("labels chips from the known classification vocabulary only", () => {
    const chips = buildThemeChips(summary({ use_changed: 2, reduced: 1 }));
    expect(chips).toEqual([
      { type: "reduced", label: "Reduced", count: 1 },
      { type: "use_changed", label: "Use changed", count: 2 },
    ]);
  });
});

describe("featureMatchesThemeFilters", () => {
  it("passes every feature when no filters are active (show all)", () => {
    expect(featureMatchesThemeFilters("demolished", [])).toBe(true);
    expect(featureMatchesThemeFilters("constructed", [])).toBe(true);
  });

  it("keeps only selected change types when filters are set", () => {
    expect(featureMatchesThemeFilters("demolished", ["demolished", "expanded"])).toBe(true);
    expect(featureMatchesThemeFilters("constructed", ["demolished", "expanded"])).toBe(false);
  });
});

describe("pruneThemeFilters", () => {
  it("drops active filters whose chips disappeared for the current year", () => {
    expect(pruneThemeFilters(["demolished", "expanded"], ["demolished", "persisting"])).toEqual([
      "demolished",
    ]);
  });
});
