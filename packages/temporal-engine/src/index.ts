import type {
  ConfidenceProfile,
  EpochDefinition,
  GhostEarthDataset,
  Place,
  Structure,
  StructureStatus,
  TemporalBounds,
} from "@ghost-earth/domain";

// ---------------------------------------------------------------------------
// Observation-Year Resolution
// ---------------------------------------------------------------------------

export interface ObservationResolution {
  selectedYear: number;
  observationYear: number | null;
  matchedEpoch: EpochDefinition | null;
  isExactMatch: boolean;
  /** Signed difference: selectedYear - observationYear (0 on exact match). */
  yearDelta: number | null;
  previousEpoch: EpochDefinition | null;
  nextEpoch: EpochDefinition | null;
  isWithinObservedSpan: boolean;
  disclosureText: string;
}

/**
 * Separates the user's selected timeline year from the nearest genuine
 * archival observation epoch. Never silently mislabels an observation year
 * as an exact match for an unobserved intermediate year.
 */
export function resolveObservationForYear(
  epochs: readonly EpochDefinition[],
  selectedYear: number,
): ObservationResolution {
  if (epochs.length === 0) {
    return {
      selectedYear,
      observationYear: null,
      matchedEpoch: null,
      isExactMatch: false,
      yearDelta: null,
      previousEpoch: null,
      nextEpoch: null,
      isWithinObservedSpan: false,
      disclosureText: `No observation epochs available for ${selectedYear}.`,
    };
  }

  const sorted = [...epochs].sort((a, b) => a.year - b.year);
  const earliest = sorted[0]!;
  const latest = sorted[sorted.length - 1]!;
  const isWithinObservedSpan = selectedYear >= earliest.year && selectedYear <= latest.year;

  let bestIndex = 0;
  let bestAbsDiff = Math.abs(sorted[0]!.year - selectedYear);

  for (let i = 1; i < sorted.length; i++) {
    const diff = Math.abs(sorted[i]!.year - selectedYear);
    // Strict '<' preserves conservative earlier-epoch tie-breaking when equidistant.
    if (diff < bestAbsDiff) {
      bestAbsDiff = diff;
      bestIndex = i;
    }
  }

  const matchedEpoch = sorted[bestIndex]!;
  const isExactMatch = matchedEpoch.year === selectedYear;
  const yearDelta = selectedYear - matchedEpoch.year;
  const previousEpoch = bestIndex > 0 ? sorted[bestIndex - 1]! : null;
  const nextEpoch = bestIndex < sorted.length - 1 ? sorted[bestIndex + 1]! : null;

  const disclosureText = isExactMatch
    ? `${matchedEpoch.year} observation — exact match (${matchedEpoch.label}).`
    : `${matchedEpoch.year} observation — nearest available source to ${selectedYear}.`;

  return {
    selectedYear,
    observationYear: matchedEpoch.year,
    matchedEpoch,
    isExactMatch,
    yearDelta,
    previousEpoch,
    nextEpoch,
    isWithinObservedSpan,
    disclosureText,
  };
}

// ---------------------------------------------------------------------------
// Structure Temporal Activity Evaluation
// ---------------------------------------------------------------------------

export type StructureTemporalState =
  | "documented_present"
  | "inferred_present"
  | "before_construction"
  | "after_demolition"
  | "uncertain";

export interface StructureTemporalEvaluation {
  state: StructureTemporalState;
  year: number;
  reason: string;
  intervalLabel: string;
}

function formatTemporalIntervalLabel(tb: TemporalBounds): string {
  if (tb.displayLabel) return tb.displayLabel;
  const start = tb.earliestKnown ?? tb.earliestPossibleConstruction;
  const end = tb.latestPossibleDemolition ?? tb.latestKnown;
  if (start !== null && end !== null) {
    return `${start}–${end}`;
  }
  if (start !== null) return `${start}–present`;
  if (end !== null) return `until ${end}`;
  return "undated interval";
}

/**
 * Evaluates a structure's existence in a given year with detailed reasoning,
 * cleanly separating documented presence, inferred continuity, construction/demolition
 * uncertainty windows, and definite absence.
 */
export function evaluateStructureTemporalState(
  structure: Structure,
  year: number,
): StructureTemporalEvaluation {
  const tb = structure.temporalBounds;
  const intervalLabel = formatTemporalIntervalLabel(tb);

  // 1. Direct footprint observation in this exact year always confirms documented presence.
  const directObs = structure.footprintObservations.find((obs) => obs.year === year);
  if (directObs) {
    return {
      state: "documented_present",
      year,
      reason: `Directly observed in ${year} archival source (${directObs.sourceId}).`,
      intervalLabel,
    };
  }

  // 2. Definitely before earliest possible construction.
  if (tb.earliestPossibleConstruction !== null && year < tb.earliestPossibleConstruction) {
    return {
      state: "before_construction",
      year,
      reason: `${year} precedes earliest possible construction year (${tb.earliestPossibleConstruction}).`,
      intervalLabel,
    };
  }
  if (
    tb.kind === "exact" &&
    tb.earliestPossibleConstruction === null &&
    tb.earliestKnown !== null &&
    year < tb.earliestKnown
  ) {
    return {
      state: "before_construction",
      year,
      reason: `${year} precedes documented exact construction year (${tb.earliestKnown}).`,
      intervalLabel,
    };
  }

  // 3. Definitely after latest possible demolition.
  if (tb.latestPossibleDemolition !== null && year > tb.latestPossibleDemolition) {
    return {
      state: "after_demolition",
      year,
      reason: `${year} is after latest possible demolition year (${tb.latestPossibleDemolition}).`,
      intervalLabel,
    };
  }
  if (
    structure.status === "vanished" &&
    tb.kind === "exact" &&
    tb.latestPossibleDemolition === null &&
    tb.latestKnown !== null &&
    year > tb.latestKnown
  ) {
    return {
      state: "after_demolition",
      year,
      reason: `${year} is after documented end year (${tb.latestKnown}) of vanished structure.`,
      intervalLabel,
    };
  }

  // 4. Within directly documented span [earliestKnown, latestKnown].
  if (tb.earliestKnown !== null && tb.latestKnown !== null) {
    if (year >= tb.earliestKnown && year <= tb.latestKnown) {
      return {
        state: "documented_present",
        year,
        reason: `${year} falls within documented existence span (${tb.earliestKnown}–${tb.latestKnown}).`,
        intervalLabel,
      };
    }
  } else if (tb.earliestKnown !== null && year === tb.earliestKnown) {
    return {
      state: "documented_present",
      year,
      reason: `Documented in ${tb.earliestKnown}.`,
      intervalLabel,
    };
  } else if (tb.latestKnown !== null && year === tb.latestKnown) {
    return {
      state: "documented_present",
      year,
      reason: `Documented in ${tb.latestKnown}.`,
      intervalLabel,
    };
  }

  // 5. Inside construction uncertainty window [earliestPossibleConstruction, latestPossibleConstruction) before earliestKnown.
  const constructionUpper = tb.latestPossibleConstruction ?? tb.earliestKnown;
  if (
    tb.earliestPossibleConstruction !== null &&
    constructionUpper !== null &&
    year >= tb.earliestPossibleConstruction &&
    year < constructionUpper
  ) {
    return {
      state: "uncertain",
      year,
      reason: `${year} falls inside the construction uncertainty window (${tb.earliestPossibleConstruction}–${constructionUpper}).`,
      intervalLabel,
    };
  }

  // 6. Inside demolition uncertainty window [earliestPossibleDemolition, latestPossibleDemolition].
  if (
    tb.earliestPossibleDemolition !== null &&
    tb.latestPossibleDemolition !== null &&
    year >= tb.earliestPossibleDemolition &&
    year <= tb.latestPossibleDemolition
  ) {
    return {
      state: "uncertain",
      year,
      reason: `${year} falls inside the demolition uncertainty window (${tb.earliestPossibleDemolition}–${tb.latestPossibleDemolition}).`,
      intervalLabel,
    };
  }

  // 7. Inferred present: definitely constructed and strictly before earliest possible demolition (or surviving).
  const constructedBy = tb.latestPossibleConstruction ?? tb.earliestKnown;
  if (constructedBy !== null && year >= constructedBy) {
    if (tb.earliestPossibleDemolition !== null && year < tb.earliestPossibleDemolition) {
      return {
        state: "inferred_present",
        year,
        reason: `Inferred standing in ${year}: constructed by ${constructedBy} and not demolished until at least ${tb.earliestPossibleDemolition}.`,
        intervalLabel,
      };
    }
    if (
      tb.earliestPossibleDemolition === null &&
      (structure.status === "surviving" || structure.status === "altered")
    ) {
      return {
        state: "inferred_present",
        year,
        reason: `Inferred standing in ${year}: ${structure.status} structure built by ${constructedBy}.`,
        intervalLabel,
      };
    }
  }

  return {
    state: "uncertain",
    year,
    reason: `Insufficient temporal bounds to confirm presence or absence in ${year}.`,
    intervalLabel,
  };
}

/**
 * Evaluates whether a structure is documented present, inferred present,
 * before construction, after demolition, or uncertain in the target year.
 */
export function isStructureActiveInYear(
  structure: Structure,
  year: number,
): StructureTemporalState {
  return evaluateStructureTemporalState(structure, year).state;
}

// ---------------------------------------------------------------------------
// Location Stratigraphic Succession Builder
// ---------------------------------------------------------------------------

export type SuccessionStepKind =
  | "structure_state"
  | "event"
  | "undocumented_gap"
  | "contemporary_state";

export interface SuccessionStep {
  id: string;
  kind: SuccessionStepKind;
  title: string;
  dateLabel: string;
  startYear: number | null;
  endYear: number | null;
  summary: string;
  entityId?: string;
  structureStatus?: StructureStatus;
  occupants?: string[];
  sourceIds: string[];
  confidence?: ConfidenceProfile;
  isGap: boolean;
}

export interface LocationSuccession {
  place: Place;
  steps: SuccessionStep[];
  hasUndocumentedGaps: boolean;
  gapCount: number;
}

function getStructureStartSortYear(structure: Structure): number {
  const tb = structure.temporalBounds;
  return tb.earliestKnown ?? tb.earliestPossibleConstruction ?? tb.latestPossibleConstruction ?? 9999;
}

function getStructureStartBoundary(structure: Structure): number | null {
  const tb = structure.temporalBounds;
  return tb.earliestPossibleConstruction ?? tb.earliestKnown ?? tb.latestPossibleConstruction;
}

function getStructureEndBoundary(structure: Structure): number | null {
  const tb = structure.temporalBounds;
  if (structure.status === "surviving" || structure.status === "altered") {
    return tb.latestKnown;
  }
  return tb.latestPossibleDemolition ?? tb.latestKnown ?? tb.earliestPossibleDemolition;
}

/**
 * Builds an ordered vertical sequence of documented historical states at a place
 * (Earlier structure -> Demolition/Transition event -> Successor -> Present),
 * explicitly inserting undocumented_gap markers wherever intermediate spans lack evidence.
 */
export function buildLocationSuccession(
  dataset: GhostEarthDataset,
  placeId: string,
): LocationSuccession | null {
  const place = dataset.places.find((p) => p.id === placeId);
  if (!place) return null;

  const orgById = new Map(dataset.organizations.map((o) => [o.id, o]));
  const structures = dataset.structures
    .filter((s) => s.placeId === placeId && s.reviewStatus !== "rejected")
    .sort((a, b) => getStructureStartSortYear(a) - getStructureStartSortYear(b));

  const structureIds = new Set(structures.map((s) => s.id));

  const events = dataset.events
    .filter(
      (e) =>
        e.reviewStatus !== "rejected" &&
        (e.placeIds.includes(placeId) || e.structureIds.some((sid) => structureIds.has(sid))),
    )
    .sort((a, b) => a.year - b.year);

  const occupancies = dataset.occupancies.filter(
    (o) => o.reviewStatus !== "rejected" && o.placeId === placeId,
  );

  // Build ordered timeline items combining structures and events
  interface RawChronItem {
    sortYear: number;
    tieOrder: number;
    step: SuccessionStep;
    endBoundary: number | null;
    startBoundary: number | null;
    isStructure: boolean;
    structureStatus?: StructureStatus;
  }

  const rawItems: RawChronItem[] = [];

  for (const s of structures) {
    const structOccupants = occupancies
      .filter((o) => o.structureId === s.id)
      .map((o) => orgById.get(o.organizationId)?.name)
      .filter((name): name is string => Boolean(name));

    const startYear = s.temporalBounds.earliestKnown ?? s.temporalBounds.earliestPossibleConstruction;
    const endYear =
      s.status === "surviving" || s.status === "altered"
        ? s.temporalBounds.latestKnown
        : (s.temporalBounds.latestPossibleDemolition ?? s.temporalBounds.latestKnown);

    rawItems.push({
      sortYear: getStructureStartSortYear(s),
      tieOrder: 0,
      startBoundary: getStructureStartBoundary(s),
      endBoundary: getStructureEndBoundary(s),
      isStructure: true,
      structureStatus: s.status,
      step: {
        id: `succ-struct-${s.id}`,
        kind: "structure_state",
        title: s.name,
        dateLabel: formatTemporalIntervalLabel(s.temporalBounds),
        startYear,
        endYear,
        summary: s.summary,
        entityId: s.id,
        structureStatus: s.status,
        occupants: structOccupants.length > 0 ? Array.from(new Set(structOccupants)) : undefined,
        sourceIds: [...s.sourceIds],
        confidence: s.confidence,
        isGap: false,
      },
    });
  }

  for (const e of events) {
    rawItems.push({
      sortYear: e.year,
      tieOrder: 1,
      startBoundary: e.year,
      endBoundary: e.endYear ?? e.year,
      isStructure: false,
      step: {
        id: `succ-event-${e.id}`,
        kind: "event",
        title: e.title,
        dateLabel: e.dateLabel,
        startYear: e.year,
        endYear: e.endYear ?? e.year,
        summary: e.summary,
        entityId: e.id,
        sourceIds: [...e.sourceIds],
        confidence: e.confidence,
        isGap: false,
      },
    });
  }

  rawItems.sort((a, b) => {
    if (a.sortYear !== b.sortYear) return a.sortYear - b.sortYear;
    return a.tieOrder - b.tieOrder;
  });

  // Insert explicit undocumented_gap steps between non-contiguous structure phases
  const steps: SuccessionStep[] = [];
  let gapCount = 0;

  let prevStructureEnd: number | null = null;
  let prevStructureWasSurviving = false;
  let latestEventBetween = false;

  for (const item of rawItems) {
    if (item.isStructure) {
      if (
        prevStructureEnd !== null &&
        !prevStructureWasSurviving &&
        item.startBoundary !== null &&
        item.startBoundary - prevStructureEnd > 1 &&
        !latestEventBetween
      ) {
        gapCount += 1;
        steps.push({
          id: `succ-gap-${placeId}-${gapCount}`,
          kind: "undocumented_gap",
          title: `Undocumented Interval (${prevStructureEnd}–${item.startBoundary})`,
          dateLabel: `${prevStructureEnd}–${item.startBoundary}`,
          startYear: prevStructureEnd,
          endYear: item.startBoundary,
          summary: `No archival records in the dataset document site occupancy or intermediate structures between ${prevStructureEnd} and ${item.startBoundary}.`,
          sourceIds: [],
          isGap: true,
        });
      }

      steps.push(item.step);
      prevStructureEnd = item.endBoundary;
      prevStructureWasSurviving =
        item.structureStatus === "surviving" || item.structureStatus === "altered";
      latestEventBetween = false;
    } else {
      steps.push(item.step);
      latestEventBetween = true;
    }
  }

  // If the site has no structures at all, note the documentary gap explicitly
  if (structures.length === 0) {
    gapCount += 1;
    steps.push({
      id: `succ-gap-${placeId}-empty`,
      kind: "undocumented_gap",
      title: "No Documented Historical Footprints",
      dateLabel: "Undocumented",
      startYear: null,
      endYear: null,
      summary: "No digitized historical structures are currently linked to this place.",
      sourceIds: [],
      isGap: true,
    });
  } else {
    // Check if the last documented structure vanished well before contemporary baseline without a documented successor
    const baselineEpoch =
      dataset.epochs.find((e) => e.isBaseline) ??
      [...dataset.epochs].sort((a, b) => b.year - a.year)[0];
    const baselineYear = baselineEpoch?.year ?? 2025;
    if (!prevStructureWasSurviving && prevStructureEnd !== null && baselineYear - prevStructureEnd > 2) {
      gapCount += 1;
      steps.push({
        id: `succ-gap-${placeId}-post-${prevStructureEnd}`,
        kind: "undocumented_gap",
        title: `Undocumented Transition (${prevStructureEnd}–${baselineYear})`,
        dateLabel: `${prevStructureEnd}–${baselineYear}`,
        startYear: prevStructureEnd,
        endYear: baselineYear,
        summary: `No archival map observations are loaded between ${prevStructureEnd} and the ${baselineYear} contemporary baseline.`,
        sourceIds: [],
        isGap: true,
      });
    }
  }

  // Terminate with contemporary state
  const baselineEpoch =
    dataset.epochs.find((e) => e.isBaseline) ??
    [...dataset.epochs].sort((a, b) => b.year - a.year)[0];
  const presentYear = baselineEpoch?.year ?? 2025;

  steps.push({
    id: `succ-present-${place.id}`,
    kind: "contemporary_state",
    title: "Present Site Context",
    dateLabel: `${presentYear} (Present)`,
    startYear: presentYear,
    endYear: presentYear,
    summary: place.contemporaryContext,
    entityId: place.id,
    sourceIds: [...place.sourceIds],
    confidence: place.confidence,
    isGap: false,
  });

  return {
    place,
    steps,
    hasUndocumentedGaps: gapCount > 0,
    gapCount,
  };
}

// ---------------------------------------------------------------------------
// Observation-Epoch Timeline Stepping
// ---------------------------------------------------------------------------

export type TimelineStepDirection = "next" | "previous" | "forward" | "backward";

/**
 * Steps strictly across genuine observation years in ascending or descending order.
 * Returns null at timeline endpoints rather than fabricating intermediate years.
 */
export function getNextObservationYear(
  epochs: readonly EpochDefinition[],
  currentYear: number,
  direction: TimelineStepDirection,
): number | null {
  if (epochs.length === 0) return null;

  const uniqueYears = Array.from(new Set(epochs.map((e) => e.year))).sort((a, b) => a - b);

  if (direction === "next" || direction === "forward") {
    for (const y of uniqueYears) {
      if (y > currentYear) return y;
    }
    return null;
  }

  for (let i = uniqueYears.length - 1; i >= 0; i--) {
    const y = uniqueYears[i]!;
    if (y < currentYear) return y;
  }
  return null;
}

/**
 * Returns the adjacent EpochDefinition in the requested direction (convenience helper for UI playback).
 */
export function getAdjacentEpoch(
  epochs: readonly EpochDefinition[],
  currentYear: number,
  direction: TimelineStepDirection,
): EpochDefinition | null {
  const nextYear = getNextObservationYear(epochs, currentYear, direction);
  if (nextYear === null) return null;
  return epochs.find((e) => e.year === nextYear) ?? null;
}
