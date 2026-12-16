import type { Structure } from "@ghost-earth/domain";

export interface MapCalloutModel {
  name: string;
  year: number;
  /** Short on-map label: "Name · year" — no distance unless data already has one. */
  label: string;
  lon: number;
  lat: number;
}

/**
 * Build the selected-structure map callout.
 * Year prefers the active explorer year when the record covers it;
 * otherwise the earliest documented year on the structure.
 */
export function buildMapCalloutModel(
  structure: Structure | null | undefined,
  selectedYear: number,
): MapCalloutModel | null {
  if (!structure) return null;

  const [lon, lat] = structure.centroid;
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;

  const observationYears = structure.footprintObservations
    .map((fo) => fo.year)
    .filter((y) => Number.isFinite(y));
  const coversSelected =
    observationYears.includes(selectedYear) ||
    (structure.temporalBounds.earliestKnown !== null &&
      structure.temporalBounds.latestKnown !== null &&
      selectedYear >= structure.temporalBounds.earliestKnown &&
      selectedYear <= structure.temporalBounds.latestKnown) ||
    (structure.temporalBounds.earliestKnown !== null &&
      structure.temporalBounds.latestKnown === null &&
      selectedYear >= structure.temporalBounds.earliestKnown);

  const year = coversSelected
    ? selectedYear
    : (structure.temporalBounds.earliestKnown ??
      observationYears.sort((a, b) => a - b)[0] ??
      selectedYear);

  return {
    name: structure.name,
    year,
    label: `${structure.name} · ${year}`,
    lon,
    lat,
  };
}
