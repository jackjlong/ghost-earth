import type {
  ConfidenceProfile,
  CoveragePolygon,
  EpochDefinition,
  GeoJSONPolygon,
  GhostEarthDataset,
  LonLat,
  Structure,
  StructureUseCategory,
} from "@ghost-earth/domain";
import {
  computePolygonIoU,
  distanceMeters,
  pointInPolygon,
  polygonAreaM2,
  polygonCentroid,
} from "./geometry.js";

export type UrbanChangeClassification =
  | "constructed"
  | "demolished"
  | "persisting"
  | "expanded"
  | "reduced"
  | "use_changed"
  | "unobserved";

export interface ChangeDetectionOptions {
  /** Minimum polygon IoU to match distinct unlinked footprints across epochs (default 0.15). */
  iouMatchThreshold?: number;
  /** Maximum centroid distance in meters for secondary spatial matching (default 20). */
  maxCentroidDistanceMeters?: number;
  /** Fractional area ratio delta to classify expanded/reduced (default 0.15 = 15%). */
  areaChangeThreshold?: number;
}

export interface EpochFootprintSnapshot {
  structure: Structure;
  geometry: GeoJSONPolygon;
  centroid: LonLat;
  areaM2: number;
  use?: string;
  primaryUseCategory: StructureUseCategory;
  sourceId: string;
}

export interface UrbanChangeItem {
  classification: UrbanChangeClassification;
  structureId: string;
  matchedStructureId?: string;
  placeId: string;
  name: string;
  fromFootprint?: GeoJSONPolygon;
  toFootprint?: GeoJSONPolygon;
  iou: number;
  centroidDistanceMeters: number | null;
  areaFromM2: number | null;
  areaToM2: number | null;
  areaDeltaM2: number | null;
  coveredInFrom: boolean;
  coveredInTo: boolean;
  secondaryChanges: string[];
  explanation: string;
  confidence: ConfidenceProfile;
}

export interface UrbanChangeSummary {
  constructed: number;
  demolished: number;
  persisting: number;
  expanded: number;
  reduced: number;
  use_changed: number;
  unobserved: number;
  comparableFootprintCount: number;
  unobservedCount: number;
  netBuiltAreaDeltaM2: number;
}

export interface UrbanChangeReport {
  fromYear: number;
  toYear: number;
  fromEpochId: string | null;
  toEpochId: string | null;
  fromObservationYear: number | null;
  toObservationYear: number | null;
  items: UrbanChangeItem[];
  summary: UrbanChangeSummary;
  coverageNote: string;
}

function findNearestEpoch(epochs: readonly EpochDefinition[], year: number): EpochDefinition | null {
  if (epochs.length === 0) return null;
  const sorted = [...epochs].sort((a, b) => a.year - b.year);
  let best = sorted[0]!;
  let bestDiff = Math.abs(best.year - year);
  for (let i = 1; i < sorted.length; i++) {
    const d = Math.abs(sorted[i]!.year - year);
    if (d < bestDiff) {
      bestDiff = d;
      best = sorted[i]!;
    }
  }
  return best;
}

function isPointCovered(point: LonLat, coveragePolys: readonly CoveragePolygon[]): boolean {
  if (coveragePolys.length === 0) return false;
  return coveragePolys.some((c) => pointInPolygon(point, c.geometry));
}

function collectEpochFootprints(
  dataset: GhostEarthDataset,
  epoch: EpochDefinition | null,
): EpochFootprintSnapshot[] {
  if (!epoch) return [];
  const origin = dataset.city.centroid;
  const snapshots: EpochFootprintSnapshot[] = [];

  for (const s of dataset.structures) {
    if (s.reviewStatus === "rejected") continue;
    const obs = s.footprintObservations.find((fo) => fo.epochId === epoch.id || fo.year === epoch.year);
    if (!obs) continue;

    const areaM2 = obs.areaM2 ?? polygonAreaM2(obs.geometry, origin);
    const centroid = polygonCentroid(obs.geometry, origin);
    snapshots.push({
      structure: s,
      geometry: obs.geometry,
      centroid,
      areaM2,
      use: obs.use,
      primaryUseCategory: obs.primaryUseCategory ?? s.primaryUseCategory,
      sourceId: obs.sourceId,
    });
  }

  return snapshots;
}

function areExplicitlyReplaced(
  dataset: GhostEarthDataset,
  fromStructure: Structure,
  toStructure: Structure,
  toYear: number,
): boolean {
  if (fromStructure.id === toStructure.id) return false;
  // Explicit graph edge indicating replacement/succession
  const hasReplacementEdge = dataset.edges.some(
    (e) =>
      (e.type === "REPLACED_BY" && e.fromId === fromStructure.id && e.toId === toStructure.id) ||
      (e.type === "PRECEDED_BY" && e.fromId === toStructure.id && e.toId === fromStructure.id),
  );
  if (hasReplacementEdge) return true;

  // Or fromStructure is documented as demolished strictly on or before toYear
  const demoMax = fromStructure.temporalBounds.latestPossibleDemolition;
  if (fromStructure.status === "vanished" && demoMax !== null && demoMax <= toYear) {
    return true;
  }
  return false;
}

/**
 * Compares aligned structure footprints between two epochs using polygon IoU,
 * centroid distance, and epoch coverage masks.
 * Scientific integrity rule: NEVER classifies absence outside a coverage mask as demolition
 * or construction — instead explicitly marks those footprints as 'unobserved'.
 */
export function detectUrbanChange(
  dataset: GhostEarthDataset,
  fromYear: number,
  toYear: number,
  options: ChangeDetectionOptions = {},
): UrbanChangeReport {
  const iouMatchThreshold = options.iouMatchThreshold ?? 0.15;
  const maxCentroidDistanceMeters = options.maxCentroidDistanceMeters ?? 20;
  const areaChangeThreshold = options.areaChangeThreshold ?? 0.15;
  const origin = dataset.city.centroid;

  const fromEpoch = findNearestEpoch(dataset.epochs, fromYear);
  const toEpoch = findNearestEpoch(dataset.epochs, toYear);

  const fromCoverage = fromEpoch
    ? dataset.coveragePolygons.filter((c) => c.epochId === fromEpoch.id)
    : [];
  const toCoverage = toEpoch
    ? dataset.coveragePolygons.filter((c) => c.epochId === toEpoch.id)
    : [];

  const fromSnaps = collectEpochFootprints(dataset, fromEpoch);
  const toSnaps = collectEpochFootprints(dataset, toEpoch);

  const matchedToIds = new Set<string>();
  const items: UrbanChangeItem[] = [];

  // Pass 1: Match each 'from' footprint to a 'to' footprint (same structureId first, then spatial IoU)
  for (const fromSnap of fromSnaps) {
    const coveredInFrom = isPointCovered(fromSnap.centroid, fromCoverage);
    const coveredInTo = isPointCovered(fromSnap.centroid, toCoverage);

    // 1a. Exact structure identity match
    let matchedTo = toSnaps.find(
      (t) => t.structure.id === fromSnap.structure.id && !matchedToIds.has(t.structure.id),
    );

    // 1b. Spatial IoU match for unlinked footprints (skipping explicitly demolished/replaced structures!)
    if (!matchedTo) {
      let bestCandidate: EpochFootprintSnapshot | undefined;
      let bestIoU = 0;
      for (const candidate of toSnaps) {
        if (matchedToIds.has(candidate.structure.id)) continue;
        if (
          areExplicitlyReplaced(
            dataset,
            fromSnap.structure,
            candidate.structure,
            toEpoch?.year ?? toYear,
          )
        ) {
          continue;
        }
        const iou = computePolygonIoU(fromSnap.geometry, candidate.geometry, origin);
        const cDist = distanceMeters(fromSnap.centroid, candidate.centroid);
        if (
          (iou >= iouMatchThreshold || (iou > 0.05 && cDist <= maxCentroidDistanceMeters)) &&
          iou > bestIoU
        ) {
          bestIoU = iou;
          bestCandidate = candidate;
        }
      }
      matchedTo = bestCandidate;
    }

    if (matchedTo) {
      matchedToIds.add(matchedTo.structure.id);
      const iou = computePolygonIoU(fromSnap.geometry, matchedTo.geometry, origin);
      const centroidDist = distanceMeters(fromSnap.centroid, matchedTo.centroid);
      const areaDeltaM2 = matchedTo.areaM2 - fromSnap.areaM2;
      const areaRatio = fromSnap.areaM2 > 0 ? matchedTo.areaM2 / fromSnap.areaM2 : 1;
      const useChanged = fromSnap.primaryUseCategory !== matchedTo.primaryUseCategory;

      const secondaryChanges: string[] = [];
      let classification: UrbanChangeClassification;
      let explanation: string;

      if (areaRatio >= 1 + areaChangeThreshold) {
        classification = "expanded";
        explanation = `Footprint expanded by ${Math.round((areaRatio - 1) * 100)}% (${Math.round(fromSnap.areaM2)} m² to ${Math.round(matchedTo.areaM2)} m², IoU ${iou.toFixed(2)}).`;
        if (useChanged) {
          secondaryChanges.push(
            `Primary use changed from ${fromSnap.primaryUseCategory} to ${matchedTo.primaryUseCategory}.`,
          );
        }
      } else if (areaRatio <= 1 - areaChangeThreshold) {
        classification = "reduced";
        explanation = `Footprint reduced by ${Math.round((1 - areaRatio) * 100)}% (${Math.round(fromSnap.areaM2)} m² to ${Math.round(matchedTo.areaM2)} m², IoU ${iou.toFixed(2)}).`;
        if (useChanged) {
          secondaryChanges.push(
            `Primary use changed from ${fromSnap.primaryUseCategory} to ${matchedTo.primaryUseCategory}.`,
          );
        }
      } else if (useChanged) {
        classification = "use_changed";
        explanation = `Footprint persisted (IoU ${iou.toFixed(2)}) while primary use changed from ${fromSnap.primaryUseCategory} to ${matchedTo.primaryUseCategory}.`;
      } else {
        classification = "persisting";
        explanation = `Structure persisted with stable footprint (IoU ${iou.toFixed(2)}, centroid shift ${centroidDist.toFixed(1)} m).`;
      }

      items.push({
        classification,
        structureId: fromSnap.structure.id,
        matchedStructureId: matchedTo.structure.id,
        placeId: fromSnap.structure.placeId,
        name: fromSnap.structure.name,
        fromFootprint: fromSnap.geometry,
        toFootprint: matchedTo.geometry,
        iou,
        centroidDistanceMeters: centroidDist,
        areaFromM2: fromSnap.areaM2,
        areaToM2: matchedTo.areaM2,
        areaDeltaM2,
        coveredInFrom,
        coveredInTo,
        secondaryChanges,
        explanation,
        confidence: fromSnap.structure.confidence,
      });
    } else {
      // Unmatched 'from' structure: MUST verify target epoch coverage mask before classifying demolition!
      const explicitlyDemolished =
        fromSnap.structure.status === "vanished" &&
        fromSnap.structure.temporalBounds.latestPossibleDemolition !== null &&
        fromSnap.structure.temporalBounds.latestPossibleDemolition <= (toEpoch?.year ?? toYear);

      if (!coveredInTo && !explicitlyDemolished) {
        items.push({
          classification: "unobserved",
          structureId: fromSnap.structure.id,
          placeId: fromSnap.structure.placeId,
          name: fromSnap.structure.name,
          fromFootprint: fromSnap.geometry,
          iou: 0,
          centroidDistanceMeters: null,
          areaFromM2: fromSnap.areaM2,
          areaToM2: null,
          areaDeltaM2: null,
          coveredInFrom,
          coveredInTo,
          secondaryChanges: [],
          explanation: `Outside ${toEpoch?.year ?? toYear} mapped coverage area — absence cannot be classified as demolition.`,
          confidence: fromSnap.structure.confidence,
        });
      } else {
        items.push({
          classification: "demolished",
          structureId: fromSnap.structure.id,
          placeId: fromSnap.structure.placeId,
          name: fromSnap.structure.name,
          fromFootprint: fromSnap.geometry,
          iou: 0,
          centroidDistanceMeters: null,
          areaFromM2: fromSnap.areaM2,
          areaToM2: 0,
          areaDeltaM2: -fromSnap.areaM2,
          coveredInFrom,
          coveredInTo,
          secondaryChanges: [],
          explanation: coveredInTo
            ? `Present in ${fromEpoch?.year ?? fromYear} and absent within ${toEpoch?.year ?? toYear} mapped coverage.`
            : `Documented demolished on or before ${toEpoch?.year ?? toYear}.`,
          confidence: fromSnap.structure.confidence,
        });
      }
    }
  }

  // Pass 2: Unmatched 'to' footprints -> constructed OR unobserved (if outside fromCoverage!)
  for (const toSnap of toSnaps) {
    if (matchedToIds.has(toSnap.structure.id)) continue;
    const coveredInFrom = isPointCovered(toSnap.centroid, fromCoverage);
    const coveredInTo = isPointCovered(toSnap.centroid, toCoverage);

    const earliestConst = toSnap.structure.temporalBounds.earliestPossibleConstruction;
    const knownBuiltAfterFrom =
      earliestConst !== null && earliestConst > (fromEpoch?.year ?? fromYear);

    if (!coveredInFrom && !knownBuiltAfterFrom) {
      items.push({
        classification: "unobserved",
        structureId: toSnap.structure.id,
        placeId: toSnap.structure.placeId,
        name: toSnap.structure.name,
        toFootprint: toSnap.geometry,
        iou: 0,
        centroidDistanceMeters: null,
        areaFromM2: null,
        areaToM2: toSnap.areaM2,
        areaDeltaM2: null,
        coveredInFrom,
        coveredInTo,
        secondaryChanges: [],
        explanation: `Outside ${fromEpoch?.year ?? fromYear} mapped coverage area — cannot confirm whether constructed after ${fromEpoch?.year ?? fromYear}.`,
        confidence: toSnap.structure.confidence,
      });
    } else {
      items.push({
        classification: "constructed",
        structureId: toSnap.structure.id,
        placeId: toSnap.structure.placeId,
        name: toSnap.structure.name,
        toFootprint: toSnap.geometry,
        iou: 0,
        centroidDistanceMeters: null,
        areaFromM2: 0,
        areaToM2: toSnap.areaM2,
        areaDeltaM2: toSnap.areaM2,
        coveredInFrom,
        coveredInTo,
        secondaryChanges: [],
        explanation: coveredInFrom
          ? `Absent in ${fromEpoch?.year ?? fromYear} mapped coverage and documented standing in ${toEpoch?.year ?? toYear}.`
          : `Documented constructed after ${fromEpoch?.year ?? fromYear} and standing in ${toEpoch?.year ?? toYear}.`,
        confidence: toSnap.structure.confidence,
      });
    }
  }

  const summary: UrbanChangeSummary = {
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
  };

  for (const item of items) {
    summary[item.classification] += 1;
    if (item.classification === "unobserved") {
      summary.unobservedCount += 1;
    } else {
      summary.comparableFootprintCount += 1;
      if (item.areaDeltaM2 !== null) {
        summary.netBuiltAreaDeltaM2 += item.areaDeltaM2;
      }
    }
  }

  const coverageNote =
    summary.unobservedCount > 0
      ? `Compared ${fromEpoch?.label ?? fromYear} against ${toEpoch?.label ?? toYear}: ${summary.unobservedCount} structure(s) fell outside one epoch's coverage mask and were classified as 'unobserved' rather than demolished or constructed.`
      : `Compared ${fromEpoch?.label ?? fromYear} against ${toEpoch?.label ?? toYear} across ${summary.comparableFootprintCount} comparable footprint(s) within mapped coverage.`;

  return {
    fromYear,
    toYear,
    fromEpochId: fromEpoch?.id ?? null,
    toEpochId: toEpoch?.id ?? null,
    fromObservationYear: fromEpoch?.year ?? null,
    toObservationYear: toEpoch?.year ?? null,
    items,
    summary,
    coverageNote,
  };
}
