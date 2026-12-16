import type {
  BBox,
  EpochDefinition,
  GhostEarthDataset,
  StructureStatus,
  StructureUseCategory,
} from "@ghost-earth/domain";
import { bboxAreaM2, polygonAreaM2 } from "./geometry.js";
import { detectUrbanChange } from "./change-detection.js";

export interface FootprintSizeBucket {
  label: string;
  minM2: number;
  maxM2: number | null;
  count: number;
}

export interface FootprintAreaDistribution {
  minM2: number;
  p25M2: number;
  medianM2: number;
  p75M2: number;
  maxM2: number;
  buckets: FootprintSizeBucket[];
}

export interface LandUseMorphologySlice {
  category: StructureUseCategory;
  count: number;
  totalAreaM2: number;
  shareOfCount: number;
  shareOfArea: number;
}

export interface PersistenceMetric {
  baselineYear: number | null;
  baselineEpochId: string | null;
  comparableBaselineCount: number;
  persistedCount: number;
  persistenceRate: number | null;
  note: string;
}

export interface UrbanMorphologyReport {
  requestedYear: number;
  observationYear: number | null;
  epochId: string | null;
  epochLabel: string | null;
  isExactEpochMatch: boolean;
  structureCount: number;
  totalBuiltFootprintAreaM2: number;
  meanFootprintAreaM2: number;
  medianFootprintAreaM2: number;
  footprintAreaDistribution: FootprintAreaDistribution;
  landUseBreakdown: LandUseMorphologySlice[];
  statusBreakdown: Record<StructureStatus, number>;
  persistenceVsEarliestEpoch: PersistenceMetric;
  denominatorAreaM2: number;
  builtCoverageRatio: number | null;
  studyExtent: {
    description: string;
    bbox: BBox;
    coveragePolygonCount: number;
  };
  coverageNote: string;
  method: string;
}

function quantile(sortedAsc: readonly number[], q: number): number {
  if (sortedAsc.length === 0) return 0;
  if (sortedAsc.length === 1) return sortedAsc[0]!;
  const pos = (sortedAsc.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  const lo = sortedAsc[base]!;
  const hi = sortedAsc[Math.min(base + 1, sortedAsc.length - 1)]!;
  return lo + rest * (hi - lo);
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

/**
 * Computes transparent urban morphology metrics for a given observation year:
 * structure count, built footprint area, median/quartiles/histogram, land-use breakdown,
 * coverage-controlled persistence vs earliest epoch, explicit denominator area, and methodology.
 */
export function computeUrbanMorphology(
  dataset: GhostEarthDataset,
  year: number,
): UrbanMorphologyReport {
  const origin = dataset.city.centroid;
  const sortedEpochs = [...dataset.epochs].sort((a, b) => a.year - b.year);
  const matchedEpoch = findNearestEpoch(sortedEpochs, year);
  const earliestEpoch = sortedEpochs[0] ?? null;

  const statusBreakdown: Record<StructureStatus, number> = {
    vanished: 0,
    surviving: 0,
    altered: 0,
    unresolved: 0,
  };

  if (!matchedEpoch) {
    const fallbackArea = bboxAreaM2(dataset.city.bbox);
    return {
      requestedYear: year,
      observationYear: null,
      epochId: null,
      epochLabel: null,
      isExactEpochMatch: false,
      structureCount: 0,
      totalBuiltFootprintAreaM2: 0,
      meanFootprintAreaM2: 0,
      medianFootprintAreaM2: 0,
      footprintAreaDistribution: {
        minM2: 0,
        p25M2: 0,
        medianM2: 0,
        p75M2: 0,
        maxM2: 0,
        buckets: [],
      },
      landUseBreakdown: [],
      statusBreakdown,
      persistenceVsEarliestEpoch: {
        baselineYear: null,
        baselineEpochId: null,
        comparableBaselineCount: 0,
        persistedCount: 0,
        persistenceRate: null,
        note: "No observation epochs available.",
      },
      denominatorAreaM2: fallbackArea,
      builtCoverageRatio: null,
      studyExtent: {
        description: dataset.city.studyAreaDescription,
        bbox: dataset.city.bbox,
        coveragePolygonCount: 0,
      },
      coverageNote: "No observation epochs are loaded in this dataset.",
      method: "Local tangent-plane metric projection (WGS84 meridional/prime-vertical scaling) over documented epoch footprint observations.",
    };
  }

  // Collect observed structures for matchedEpoch
  const areas: number[] = [];
  const useTotals = new Map<StructureUseCategory, { count: number; areaM2: number }>();

  for (const s of dataset.structures) {
    if (s.reviewStatus === "rejected") continue;
    const fo = s.footprintObservations.find(
      (o) => o.epochId === matchedEpoch.id || o.year === matchedEpoch.year,
    );
    if (!fo) continue;

    const areaM2 = fo.areaM2 ?? polygonAreaM2(fo.geometry, origin);
    areas.push(areaM2);
    statusBreakdown[s.status] += 1;

    const cat = fo.primaryUseCategory ?? s.primaryUseCategory;
    const existing = useTotals.get(cat) ?? { count: 0, areaM2: 0 };
    existing.count += 1;
    existing.areaM2 += areaM2;
    useTotals.set(cat, existing);
  }

  areas.sort((a, b) => a - b);
  const structureCount = areas.length;
  const totalBuiltFootprintAreaM2 = areas.reduce((acc, a) => acc + a, 0);
  const meanFootprintAreaM2 = structureCount > 0 ? totalBuiltFootprintAreaM2 / structureCount : 0;
  const medianFootprintAreaM2 = quantile(areas, 0.5);

  const bucketDefs: Array<{ label: string; minM2: number; maxM2: number | null }> = [
    { label: "< 250 m²", minM2: 0, maxM2: 250 },
    { label: "250–1,000 m²", minM2: 250, maxM2: 1000 },
    { label: "1,000–3,000 m²", minM2: 1000, maxM2: 3000 },
    { label: "3,000–10,000 m²", minM2: 3000, maxM2: 10000 },
    { label: "≥ 10,000 m²", minM2: 10000, maxM2: null },
  ];

  const buckets: FootprintSizeBucket[] = bucketDefs.map((b) => ({
    ...b,
    count: areas.filter((a) => a >= b.minM2 && (b.maxM2 === null || a < b.maxM2)).length,
  }));

  const footprintAreaDistribution: FootprintAreaDistribution = {
    minM2: structureCount > 0 ? areas[0]! : 0,
    p25M2: quantile(areas, 0.25),
    medianM2: medianFootprintAreaM2,
    p75M2: quantile(areas, 0.75),
    maxM2: structureCount > 0 ? areas[areas.length - 1]! : 0,
    buckets,
  };

  const landUseBreakdown: LandUseMorphologySlice[] = Array.from(useTotals.entries())
    .map(([category, agg]) => ({
      category,
      count: agg.count,
      totalAreaM2: agg.areaM2,
      shareOfCount: structureCount > 0 ? agg.count / structureCount : 0,
      shareOfArea: totalBuiltFootprintAreaM2 > 0 ? agg.areaM2 / totalBuiltFootprintAreaM2 : 0,
    }))
    .sort((a, b) => b.totalAreaM2 - a.totalAreaM2);

  // Explicit denominator area from epoch CoveragePolygons (or city bbox fallback clearly noted)
  const epochCoverage = dataset.coveragePolygons.filter((c) => c.epochId === matchedEpoch.id);
  const coverageAreaM2 = epochCoverage.reduce(
    (sum, cov) => sum + (cov.areaM2 ?? polygonAreaM2(cov.geometry, origin)),
    0,
  );
  const denominatorAreaM2 = coverageAreaM2 > 0 ? coverageAreaM2 : bboxAreaM2(dataset.city.bbox);
  const builtCoverageRatio =
    denominatorAreaM2 > 0 ? totalBuiltFootprintAreaM2 / denominatorAreaM2 : null;

  // Coverage-controlled persistence rate vs earliest epoch
  let persistenceVsEarliestEpoch: PersistenceMetric;
  if (!earliestEpoch) {
    persistenceVsEarliestEpoch = {
      baselineYear: null,
      baselineEpochId: null,
      comparableBaselineCount: 0,
      persistedCount: 0,
      persistenceRate: null,
      note: "No baseline epoch available.",
    };
  } else if (earliestEpoch.id === matchedEpoch.id) {
    persistenceVsEarliestEpoch = {
      baselineYear: earliestEpoch.year,
      baselineEpochId: earliestEpoch.id,
      comparableBaselineCount: structureCount,
      persistedCount: structureCount,
      persistenceRate: structureCount > 0 ? 1 : null,
      note: `Selected epoch (${matchedEpoch.year}) is the earliest documented baseline epoch.`,
    };
  } else {
    const change = detectUrbanChange(dataset, earliestEpoch.year, matchedEpoch.year);
    // Only baseline footprints that were comparable (covered in target epoch or explicitly demolished) belong in the denominator!
    const baselineItems = change.items.filter((i) => i.fromFootprint !== undefined);
    const comparableBaseline = baselineItems.filter((i) => i.classification !== "unobserved");
    const persisted = comparableBaseline.filter(
      (i) =>
        i.classification === "persisting" ||
        i.classification === "expanded" ||
        i.classification === "reduced" ||
        i.classification === "use_changed",
    );
    const excludedCount = baselineItems.length - comparableBaseline.length;
    persistenceVsEarliestEpoch = {
      baselineYear: earliestEpoch.year,
      baselineEpochId: earliestEpoch.id,
      comparableBaselineCount: comparableBaseline.length,
      persistedCount: persisted.length,
      persistenceRate:
        comparableBaseline.length > 0 ? persisted.length / comparableBaseline.length : null,
      note:
        excludedCount > 0
          ? `${persisted.length} of ${comparableBaseline.length} comparable ${earliestEpoch.year} footprints persisted to ${matchedEpoch.year} (${excludedCount} baseline footprint(s) outside ${matchedEpoch.year} coverage excluded from denominator).`
          : `${persisted.length} of ${comparableBaseline.length} ${earliestEpoch.year} footprints persisted to ${matchedEpoch.year}.`,
    };
  }

  const isExactEpochMatch = matchedEpoch.year === year;
  const coverageNote =
    epochCoverage.length > 0
      ? `Denominator (${Math.round(denominatorAreaM2).toLocaleString("en-US")} m²) derived from ${epochCoverage.length} georeferenced coverage polygon(s) for ${matchedEpoch.label}.${isExactEpochMatch ? "" : ` Nearest observation (${matchedEpoch.year}) used for requested year ${year}.`}`
      : `No explicit coverage polygon defined for ${matchedEpoch.label}; denominator falls back to city study bbox (${Math.round(denominatorAreaM2).toLocaleString("en-US")} m²).`;

  return {
    requestedYear: year,
    observationYear: matchedEpoch.year,
    epochId: matchedEpoch.id,
    epochLabel: matchedEpoch.label,
    isExactEpochMatch,
    structureCount,
    totalBuiltFootprintAreaM2,
    meanFootprintAreaM2,
    medianFootprintAreaM2,
    footprintAreaDistribution,
    landUseBreakdown,
    statusBreakdown,
    persistenceVsEarliestEpoch,
    denominatorAreaM2,
    builtCoverageRatio,
    studyExtent: {
      description: dataset.city.studyAreaDescription,
      bbox: dataset.city.bbox,
      coveragePolygonCount: epochCoverage.length,
    },
    coverageNote,
    method:
      "Planar Shoelace footprint area in local WGS84 tangent meters around city centroid; persistence excludes baseline structures outside target coverage masks.",
  };
}
