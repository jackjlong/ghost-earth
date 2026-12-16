import type { Feature, FeatureCollection } from "geojson";
import type {
  ArchivalPhotograph,
  BBox,
  CoveragePolygon,
  GeoJSONPolygon,
  GhostEarthDataset,
  HistoricalMapSheet,
  LonLat,
  Structure,
} from "@ghost-earth/domain";
import {
  evaluateStructureTemporalState,
  resolveObservationForYear,
  type ObservationResolution,
} from "@ghost-earth/temporal-engine";
import { detectUrbanChange, type UrbanChangeReport } from "@ghost-earth/spatial-engine";

export interface SheetRasterSpec {
  sheet: HistoricalMapSheet;
  coordinates: [LonLat, LonLat, LonLat, LonLat];
}

export function getSheetCornerCoordinates(
  sheet: HistoricalMapSheet,
): [LonLat, LonLat, LonLat, LonLat] {
  if (sheet.cornerCoordinates) {
    return sheet.cornerCoordinates;
  }
  const [minLon, minLat, maxLon, maxLat] = sheet.bounds;
  return [
    [minLon, maxLat], // top-left
    [maxLon, maxLat], // top-right
    [maxLon, minLat], // bottom-right
    [minLon, minLat], // bottom-left
  ];
}

export function getActiveEpochSheets(
  dataset: GhostEarthDataset,
  year: number,
  activeSheetIds: readonly string[],
  sheetsInitialized = true,
): {
  resolution: ObservationResolution;
  epochSheets: HistoricalMapSheet[];
  enabledSheets: SheetRasterSpec[];
} {
  const resolution = resolveObservationForYear(dataset.epochs, year);
  const matched = resolution.matchedEpoch;
  if (!matched || matched.isBaseline) {
    return { resolution, epochSheets: [], enabledSheets: [] };
  }

  const sheetIdSet = new Set(matched.mapSheetIds);
  const epochSheets = dataset.mapSheets.filter(
    (sheet) =>
      sheet.reviewStatus !== "rejected" &&
      (sheet.epochId === matched.id || sheetIdSet.has(sheet.id) || sheet.year === matched.year),
  );

  const activeSet = new Set(activeSheetIds);
  const enabledSheets = epochSheets
    .filter((sheet) => !sheetsInitialized || activeSet.has(sheet.id))
    .map((sheet) => ({
      sheet,
      coordinates: getSheetCornerCoordinates(sheet),
    }));

  return { resolution, epochSheets, enabledSheets };
}

export function buildSheetBoundariesGeoJSON(
  sheets: readonly HistoricalMapSheet[],
): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: sheets.map((sheet) => {
      const coords = getSheetCornerCoordinates(sheet);
      const geometry: GeoJSONPolygon = sheet.coveragePolygon ?? {
        type: "Polygon",
        coordinates: [[coords[0], coords[1], coords[2], coords[3], coords[0]]],
      };
      return {
        type: "Feature",
        id: sheet.id,
        properties: {
          id: sheet.id,
          title: sheet.title,
          year: sheet.year,
          scaleLabel: sheet.scaleLabel ?? "",
          rmsErrorMeters: sheet.georef.rmsErrorMeters ?? -1,
        },
        geometry,
      };
    }),
  };
}

export function buildCoverageMaskGeoJSON(
  dataset: GhostEarthDataset,
  epochIds: readonly string[],
): FeatureCollection {
  const idSet = new Set(epochIds);
  const polys: CoveragePolygon[] = dataset.coveragePolygons.filter((poly) =>
    idSet.has(poly.epochId),
  );
  return {
    type: "FeatureCollection",
    features: polys.map((poly) => ({
      type: "Feature",
      id: poly.id,
      properties: {
        id: poly.id,
        label: poly.label,
        year: poly.year,
        coverageKind: poly.coverageKind,
      },
      geometry: poly.geometry,
    })),
  };
}

/**
 * Builds a subtle "research gap" mask polygon covering the downtown Dallas study bbox
 * with holes cut out for every covered polygon in the active epoch.
 */
export function buildResearchGapMaskGeoJSON(
  dataset: GhostEarthDataset,
  epochId: string | null,
): FeatureCollection {
  const [minLon, minLat, maxLon, maxLat]: BBox = [-96.814, 32.773, -96.788, 32.789];
  const outerRing: LonLat[] = [
    [minLon, minLat],
    [maxLon, minLat],
    [maxLon, maxLat],
    [minLon, maxLat],
    [minLon, minLat],
  ];

  const holes: LonLat[][] = [];
  if (epochId) {
    const polys = dataset.coveragePolygons.filter((c) => c.epochId === epochId);
    for (const poly of polys) {
      if (poly.geometry.type === "Polygon" && poly.geometry.coordinates[0]) {
        holes.push(poly.geometry.coordinates[0]);
      } else if (poly.geometry.type === "MultiPolygon") {
        for (const part of poly.geometry.coordinates) {
          if (part[0]) holes.push(part[0]);
        }
      }
    }
  }

  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { label: "Outside archival map coverage for active epoch" },
        geometry: {
          type: "Polygon",
          coordinates: [outerRing, ...holes],
        },
      },
    ],
  };
}

function selectBestFootprintForYear(structure: Structure, year: number): GeoJSONPolygon {
  if (structure.footprintObservations.length === 0) {
    return structure.geometry;
  }
  const exact = structure.footprintObservations.find((obs) => obs.year === year);
  if (exact) return exact.geometry;

  // Prefer nearest footprint observation when one exists within 30 years
  let best = structure.footprintObservations[0]!;
  let bestDiff = Math.abs(best.year - year);
  for (let i = 1; i < structure.footprintObservations.length; i++) {
    const candidate = structure.footprintObservations[i]!;
    const diff = Math.abs(candidate.year - year);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = candidate;
    }
  }
  return bestDiff <= 30 ? best.geometry : structure.geometry;
}

export function buildContemporaryContextGeoJSON(
  dataset: GhostEarthDataset,
): FeatureCollection {
  const baselineEpoch =
    dataset.epochs.find((e) => e.isBaseline) ??
    [...dataset.epochs].sort((a, b) => b.year - a.year)[0];
  const baselineYear = baselineEpoch?.year ?? 2026;

  const features: Feature[] = [];
  for (const s of dataset.structures) {
    if (s.reviewStatus === "rejected") continue;
    if (s.status === "vanished") continue;
    const obs = s.footprintObservations.find(
      (f) => f.epochId === baselineEpoch?.id || f.year === baselineYear,
    );
    features.push({
      type: "Feature",
      properties: {
        id: s.id,
        placeId: s.placeId,
        name: s.name,
      },
      geometry: obs ? obs.geometry : s.geometry,
    });
  }

  return { type: "FeatureCollection", features };
}

export function buildStructuresGeoJSON(
  dataset: GhostEarthDataset,
  year: number,
  selectedStructureId: string | null,
  selectedPlaceId: string | null,
  highlightedEntityIds: readonly string[],
): FeatureCollection {
  const highlightSet = new Set(highlightedEntityIds);
  const researchedPlaceIds = new Set(
    dataset.places
      .filter((p) => p.confidence.sourceReliability !== "contemporary_survey")
      .map((p) => p.id),
  );

  const features: Feature[] = [];
  for (const structure of dataset.structures) {
    if (structure.reviewStatus === "rejected") continue;

    const evalResult = evaluateStructureTemporalState(structure, year);
    const isActiveInYear =
      evalResult.state === "documented_present" || evalResult.state === "inferred_present";
    const isResearched =
      structure.confidence.sourceReliability !== "contemporary_survey" ||
      structure.status === "vanished" ||
      researchedPlaceIds.has(structure.placeId);
    const isSelected =
      structure.id === selectedStructureId || structure.placeId === selectedPlaceId;
    const isHighlighted =
      highlightSet.has(structure.id) || highlightSet.has(structure.placeId);

    const hasKnownHeight =
      structure.estimatedHeightMeters !== null &&
      Number.isFinite(structure.estimatedHeightMeters) &&
      structure.estimatedHeightMeters > 0;
    const extrusionHeight = hasKnownHeight ? structure.estimatedHeightMeters! : 0.8;
    const note = (structure.heightDerivationNote ?? "").toLowerCase();
    const heightClass = !hasKnownHeight
      ? "unknown"
      : note.includes("illustrative")
        ? "illustrative"
        : "estimated";
    // Archival / survey footprints are documented; story-count heights are estimated unless marked illustrative.
    const geometryClass =
      heightClass === "illustrative"
        ? "illustrative"
        : hasKnownHeight
          ? "estimated"
          : "documented";

    features.push({
      type: "Feature",
      id: structure.id,
      properties: {
        id: structure.id,
        placeId: structure.placeId,
        name: structure.name,
        status: structure.status,
        temporalState: evalResult.state,
        temporalReason: evalResult.reason,
        intervalLabel: evalResult.intervalLabel,
        isActiveInYear,
        isResearched,
        isSelected,
        isHighlighted,
        stories: structure.stories ?? -1,
        estimatedHeightMeters: structure.estimatedHeightMeters ?? -1,
        hasKnownHeight,
        extrusionHeight,
        primaryUseCategory: structure.primaryUseCategory,
        heightDerivationNote: structure.heightDerivationNote,
        geometryClass,
        heightClass,
      },
      geometry: selectBestFootprintForYear(structure, year),
    });
  }

  return { type: "FeatureCollection", features };
}

export function resolveChronologicalChangeYears(
  dataset: GhostEarthDataset,
  selectedYear: number,
  comparisonYear: number,
): { fromYear: number; toYear: number } {
  if (selectedYear !== comparisonYear) {
    return {
      fromYear: Math.min(selectedYear, comparisonYear),
      toYear: Math.max(selectedYear, comparisonYear),
    };
  }
  const sorted = [...dataset.epochs].sort((a, b) => a.year - b.year);
  if (sorted.length >= 2) {
    const earliest = sorted[0]!.year;
    const latest = sorted[sorted.length - 1]!.year;
    return selectedYear === latest
      ? { fromYear: earliest, toYear: latest }
      : { fromYear: selectedYear, toYear: latest };
  }
  return { fromYear: selectedYear, toYear: comparisonYear };
}

export function buildUrbanChangeGeoJSON(
  dataset: GhostEarthDataset,
  selectedYear: number,
  comparisonYear: number,
): {
  report: UrbanChangeReport;
  geojson: FeatureCollection;
  fromYear: number;
  toYear: number;
} {
  const { fromYear, toYear } = resolveChronologicalChangeYears(
    dataset,
    selectedYear,
    comparisonYear,
  );
  const report = detectUrbanChange(dataset, fromYear, toYear);

  const features: Feature[] = [];
  for (const item of report.items) {
    const geometry = item.toFootprint ?? item.fromFootprint;
    if (!geometry) continue;
    features.push({
      type: "Feature",
      properties: {
        structureId: item.structureId,
        placeId: item.placeId,
        name: item.name,
        classification: item.classification,
        explanation: item.explanation,
        areaFromM2: item.areaFromM2 ?? -1,
        areaToM2: item.areaToM2 ?? -1,
      },
      geometry,
    });
  }

  return {
    report,
    geojson: { type: "FeatureCollection", features },
    fromYear,
    toYear,
  };
}

export function buildInfrastructureGeoJSON(
  dataset: GhostEarthDataset,
): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: dataset.infrastructure
      .filter((item) => item.reviewStatus !== "rejected")
      .map((item) => ({
        type: "Feature",
        properties: {
          id: item.id,
          name: item.name,
          infrastructureType: item.infrastructureType,
          status: item.status,
          summary: item.summary,
          operator: item.operator ?? "",
          dateLabel: item.temporalBounds.displayLabel ?? "",
        },
        geometry: item.geometry,
      })),
  };
}

/**
 * Generates a subtle directional field-of-view wedge polygon in WGS84
 * for archival photographs with an established camera bearing (`viewBearingDeg !== null`).
 */
function buildCameraConePolygon(
  origin: LonLat,
  bearingDeg: number,
  lengthMeters = 75,
  halfAngleDeg = 22,
): GeoJSONPolygon {
  const [lon0, lat0] = origin;
  const metersPerDegLat = 111_320;
  const metersPerDegLon = 111_320 * Math.cos((lat0 * Math.PI) / 180);

  const projectPoint = (angleDeg: number, distMeters: number): LonLat => {
    const rad = (angleDeg * Math.PI) / 180;
    const dx = Math.sin(rad) * distMeters;
    const dy = Math.cos(rad) * distMeters;
    return [lon0 + dx / metersPerDegLon, lat0 + dy / metersPerDegLat];
  };

  const p1 = projectPoint(bearingDeg - halfAngleDeg, lengthMeters);
  const p2 = projectPoint(bearingDeg, lengthMeters * 1.06);
  const p3 = projectPoint(bearingDeg + halfAngleDeg, lengthMeters);

  return {
    type: "Polygon",
    coordinates: [[origin, p1, p2, p3, origin]],
  };
}

export function buildPhotoMarkersAndConesGeoJSON(
  dataset: GhostEarthDataset,
): {
  points: FeatureCollection;
  cones: FeatureCollection;
  locatedPhotos: ArchivalPhotograph[];
} {
  const locatedPhotos = dataset.photographs.filter(
    (p) => p.reviewStatus !== "rejected" && p.cameraLocation !== null,
  );

  const pointFeatures: Feature[] = locatedPhotos.map((photo) => ({
    type: "Feature",
    properties: {
      id: photo.id,
      title: photo.title,
      dateLabel: photo.dateLabel,
      institution: photo.institution,
      locationCertainty: photo.locationCertainty,
      hasBearing: photo.viewBearingDeg !== null,
    },
    geometry: {
      type: "Point",
      coordinates: photo.cameraLocation!,
    },
  }));

  const coneFeatures: Feature[] = locatedPhotos
    .filter((photo) => photo.viewBearingDeg !== null)
    .map((photo) => ({
      type: "Feature",
      properties: {
        id: photo.id,
        title: photo.title,
      },
      geometry: buildCameraConePolygon(photo.cameraLocation!, photo.viewBearingDeg!),
    }));

  return {
    points: { type: "FeatureCollection", features: pointFeatures },
    cones: { type: "FeatureCollection", features: coneFeatures },
    locatedPhotos,
  };
}

/**
 * Generates an accurate WGS84 circle polygon + crosshair lines around an X-Ray point.
 */
export function buildXRayOverlayGeoJSON(
  point: LonLat | null,
  radiusMeters: number,
): {
  circle: FeatureCollection;
  crosshair: FeatureCollection;
} {
  if (!point) {
    return {
      circle: { type: "FeatureCollection", features: [] },
      crosshair: { type: "FeatureCollection", features: [] },
    };
  }

  const [lon0, lat0] = point;
  const metersPerDegLat = 111_320;
  const metersPerDegLon = 111_320 * Math.cos((lat0 * Math.PI) / 180);

  const ring: LonLat[] = [];
  const steps = 48;
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const dx = Math.cos(theta) * radiusMeters;
    const dy = Math.sin(theta) * radiusMeters;
    ring.push([lon0 + dx / metersPerDegLon, lat0 + dy / metersPerDegLat]);
  }

  const crossArmMeters = Math.max(radiusMeters * 1.35, 35);
  const dLon = crossArmMeters / metersPerDegLon;
  const dLat = crossArmMeters / metersPerDegLat;

  return {
    circle: {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { radiusMeters },
          geometry: {
            type: "Polygon",
            coordinates: [ring],
          },
        },
      ],
    },
    crosshair: {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { axis: "ew" },
          geometry: {
            type: "LineString",
            coordinates: [
              [lon0 - dLon, lat0],
              [lon0 + dLon, lat0],
            ],
          },
        },
        {
          type: "Feature",
          properties: { axis: "ns" },
          geometry: {
            type: "LineString",
            coordinates: [
              [lon0, lat0 - dLat],
              [lon0, lat0 + dLat],
            ],
          },
        },
        {
          type: "Feature",
          properties: { axis: "center" },
          geometry: {
            type: "Point",
            coordinates: point,
          },
        },
      ],
    },
  };
}
