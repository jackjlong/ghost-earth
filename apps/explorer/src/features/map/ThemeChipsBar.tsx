import { useEffect, useMemo } from "react";
import type { UrbanChangeClassification } from "@ghost-earth/spatial-engine";
import { buildUrbanChangeGeoJSON } from "./mapDataBuilders";
import { buildThemeChips, pruneThemeFilters } from "./themeChips";
import { useExplorerStore } from "../../state/explorerStore";
import "./themeChips.css";

export function ThemeChipsBar() {
  const dataset = useExplorerStore((s) => s.dataset);
  const mode = useExplorerStore((s) => s.mode);
  const selectedYear = useExplorerStore((s) => s.selectedYear);
  const comparisonYear = useExplorerStore((s) => s.comparisonYear);
  const changeThemeFilters = useExplorerStore((s) => s.changeThemeFilters);
  const toggleChangeThemeFilter = useExplorerStore((s) => s.toggleChangeThemeFilter);
  const clearChangeThemeFilters = useExplorerStore((s) => s.clearChangeThemeFilters);
  const setChangeThemeFilters = useExplorerStore((s) => s.setChangeThemeFilters);

  const chips = useMemo(() => {
    if (!dataset || mode !== "change") return [];
    const report = buildUrbanChangeGeoJSON(dataset, selectedYear, comparisonYear).report;
    return buildThemeChips(report.summary);
  }, [dataset, mode, selectedYear, comparisonYear]);

  const totalCount = useMemo(
    () => chips.reduce((acc, chip) => acc + chip.count, 0),
    [chips],
  );

  // When the year pair changes, drop filters whose types disappeared.
  useEffect(() => {
    if (mode !== "change") return;
    const visible = chips.map((c) => c.type);
    const next = pruneThemeFilters(changeThemeFilters, visible);
    if (
      next.length !== changeThemeFilters.length ||
      next.some((t, i) => t !== changeThemeFilters[i])
    ) {
      setChangeThemeFilters(next);
    }
  }, [mode, chips, changeThemeFilters, setChangeThemeFilters]);

  if (mode !== "change" || chips.length === 0) return null;

  const allActive = changeThemeFilters.length === 0;

  return (
    <div
      className="ge-theme-chips"
      role="toolbar"
      aria-label="Filter urban change types"
      data-testid="theme-chips-bar"
    >
      <button
        type="button"
        className={`ge-theme-chip ${allActive ? "is-active" : ""}`}
        data-testid="theme-chip-all"
        aria-pressed={allActive}
        onClick={() => clearChangeThemeFilters()}
      >
        All <span className="ge-theme-chip__count">{totalCount}</span>
      </button>
      {chips.map((chip) => {
        const active =
          changeThemeFilters.length > 0 &&
          changeThemeFilters.includes(chip.type as UrbanChangeClassification);
        return (
          <button
            key={chip.type}
            type="button"
            className={`ge-theme-chip ge-theme-chip--${chip.type} ${active ? "is-active" : ""}`}
            data-testid={`theme-chip-${chip.type}`}
            aria-pressed={active}
            onClick={() => toggleChangeThemeFilter(chip.type)}
          >
            {chip.label} <span className="ge-theme-chip__count">{chip.count}</span>
          </button>
        );
      })}
    </div>
  );
}
