import type {
  ArchivalPhotograph,
  CoveragePolygon,
  EpochDefinition,
  GhostEarthDataset,
  HistoricalEvent,
  HistoricalInfrastructure,
  LonLat,
  Observation,
  Occupancy,
  Organization,
  Place,
  Structure,
} from "@ghost-earth/domain";
import {
  distanceMeters,
  distancePointToLineStringMeters,
  distancePointToPolygonMeters,
  pointInPolygon,
} from "./geometry.js";

export interface SpatialCoverageGap {
  epochId: string;
  year: number;
  label: string;
  reason: string;
}

export interface SpatialXRayObservationHit {
  observation: Observation;
  structure?: Structure;
  place?: Place;
  distanceMeters: number;
  hitKind: "direct_hit" | "uncertainty_radius";
}

export interface SpatialXRayEpochLayer {
  epoch: EpochDefinition;
  isCovered: boolean;
  coveragePolygons: CoveragePolygon[];
  observations: SpatialXRayObservationHit[];
  structures: Structure[];
  occupancies: Array<{ occupancy: Occupancy; organization?: Organization }>;
  events: HistoricalEvent[];
  gapDisclosure: string | null;
}

export interface SpatialXRayResult {
  queryPoint: LonLat;
  searchRadiusMeters: number;
  contemporaryContext: {
    summary: string;
    matchedPlaces: Place[];
    survivingStructures: Structure[];
  };
  matchedPlaces: Array<{ place: Place; distanceMeters: number; isDirectHit: boolean }>;
  chronologicalLayers: SpatialXRayEpochLayer[];
  matchingStructures: Array<{ structure: Structure; distanceMeters: number; isDirectHit: boolean }>;
  occupancies: Array<{ occupancy: Occupancy; organization?: Organization }>;
  events: HistoricalEvent[];
  nearbyPhotographs: Array<{ photograph: ArchivalPhotograph; distanceMeters: number }>;
  nearbyInfrastructure: Array<{ infrastructure: HistoricalInfrastructure; distanceMeters: number }>;
  coverageGaps: SpatialCoverageGap[];
  hasHistoricalEvidence: boolean;
  disclosureNote: string;
}

function distanceToObservationGeometry(
  point: LonLat,
  obs: Observation,
  origin: LonLat,
): number {
  switch (obs.geometry.type) {
    case "Point":
      return distanceMeters(point, obs.geometry.coordinates);
    case "LineString":
      return distancePointToLineStringMeters(point, obs.geometry, origin);
    case "Polygon":
    case "MultiPolygon":
      return distancePointToPolygonMeters(point, obs.geometry, origin);
  }
}

function occupancyMatchesYear(occ: Occupancy, year: number): boolean {
  const tb = occ.temporalBounds;
  const start = tb.earliestKnown ?? tb.earliestPossibleConstruction;
  const end = tb.latestPossibleDemolition ?? tb.latestKnown;
  if (start !== null && year < start) return false;
  if (end !== null && year > end) return false;
  return start !== null || end !== null;
}

/**
 * Spatial X-Ray drill-down at a WGS84 coordinate [lon, lat].
 * Returns chronological layers intersecting the coordinate or its positional uncertainty radius,
 * matching places/structures/occupancies/events/photographs, and explicit coverage gaps.
 * Never fabricates history when archival evidence is absent.
 */
export function runSpatialXRay(
  dataset: GhostEarthDataset,
  point: LonLat,
  radiusMeters = 25,
): SpatialXRayResult {
  const origin = dataset.city.centroid;
  const activePlaces = dataset.places.filter((p) => p.reviewStatus !== "rejected");
  const activeStructures = dataset.structures.filter((s) => s.reviewStatus !== "rejected");
  const activeObservations = dataset.observations.filter((o) => o.reviewStatus !== "rejected");
  const activeOccupancies = dataset.occupancies.filter((o) => o.reviewStatus !== "rejected");
  const activeEvents = dataset.events.filter((e) => e.reviewStatus !== "rejected");
  const activeInfra = dataset.infrastructure.filter((i) => i.reviewStatus !== "rejected");
  const activePhotos = dataset.photographs.filter((p) => p.reviewStatus !== "rejected");

  const placeById = new Map(activePlaces.map((p) => [p.id, p]));
  const structureById = new Map(activeStructures.map((s) => [s.id, s]));
  const orgById = new Map(dataset.organizations.map((o) => [o.id, o]));

  // 1. Match places intersecting point or within radiusMeters
  const matchedPlaces: SpatialXRayResult["matchedPlaces"] = [];
  for (const place of activePlaces) {
    const dist =
      place.geometry.type === "Polygon"
        ? distancePointToPolygonMeters(point, place.geometry, origin)
        : distanceMeters(point, place.geometry.coordinates);
    if (dist <= radiusMeters) {
      matchedPlaces.push({ place, distanceMeters: dist, isDirectHit: dist === 0 });
    }
  }
  matchedPlaces.sort((a, b) => a.distanceMeters - b.distanceMeters);
  const matchedPlaceIds = new Set(matchedPlaces.map((m) => m.place.id));

  // 2. Match structures intersecting point or within radiusMeters (checking canonical + footprint observations)
  const matchingStructures: SpatialXRayResult["matchingStructures"] = [];
  for (const structure of activeStructures) {
    let bestDist = distancePointToPolygonMeters(point, structure.geometry, origin);
    let maxUncertainty = 0;
    for (const fo of structure.footprintObservations) {
      const d = distancePointToPolygonMeters(point, fo.geometry, origin);
      if (d < bestDist) bestDist = d;
      if (fo.positionalUncertaintyMeters > maxUncertainty) {
        maxUncertainty = fo.positionalUncertaintyMeters;
      }
    }
    const effectiveRadius = Math.max(radiusMeters, maxUncertainty);
    if (bestDist <= effectiveRadius) {
      matchingStructures.push({
        structure,
        distanceMeters: bestDist,
        isDirectHit: bestDist === 0,
      });
      if (!matchedPlaceIds.has(structure.placeId)) {
        const parentPlace = placeById.get(structure.placeId);
        if (parentPlace) {
          matchedPlaces.push({
            place: parentPlace,
            distanceMeters: bestDist,
            isDirectHit: bestDist === 0,
          });
          matchedPlaceIds.add(parentPlace.id);
        }
      }
    }
  }
  matchingStructures.sort((a, b) => a.distanceMeters - b.distanceMeters);
  const matchedStructureIds = new Set(matchingStructures.map((m) => m.structure.id));

  // 3. Occupancies and events linked to matched places/structures
  const occupancies = activeOccupancies
    .filter(
      (o) =>
        matchedPlaceIds.has(o.placeId) ||
        (o.structureId ? matchedStructureIds.has(o.structureId) : false),
    )
    .map((occupancy) => ({
      occupancy,
      organization: orgById.get(occupancy.organizationId),
    }));

  const events = activeEvents
    .filter(
      (e) =>
        e.placeIds.some((pid) => matchedPlaceIds.has(pid)) ||
        e.structureIds.some((sid) => matchedStructureIds.has(sid)),
    )
    .sort((a, b) => a.year - b.year);

  // 4. Nearby archival photographs (linked OR camera within max(radius * 4, 150m))
  const photoRadius = Math.max(radiusMeters * 4, 150);
  const nearbyPhotographs: SpatialXRayResult["nearbyPhotographs"] = [];
  for (const photo of activePhotos) {
    const isLinked = photo.relatedEntityIds.some(
      (eid) => matchedPlaceIds.has(eid) || matchedStructureIds.has(eid),
    );
    const camDist = photo.cameraLocation ? distanceMeters(point, photo.cameraLocation) : null;
    if (isLinked || (camDist !== null && camDist <= photoRadius)) {
      nearbyPhotographs.push({
        photograph: photo,
        distanceMeters: camDist ?? 0,
      });
    }
  }
  nearbyPhotographs.sort((a, b) => a.distanceMeters - b.distanceMeters);

  // 5. Nearby historical infrastructure
  const infraRadius = Math.max(radiusMeters * 2, 60);
  const nearbyInfrastructure: SpatialXRayResult["nearbyInfrastructure"] = [];
  for (const infra of activeInfra) {
    const dist =
      infra.geometry.type === "LineString"
        ? distancePointToLineStringMeters(point, infra.geometry, origin)
        : distancePointToPolygonMeters(point, infra.geometry, origin);
    if (dist <= infraRadius) {
      nearbyInfrastructure.push({ infrastructure: infra, distanceMeters: dist });
    }
  }
  nearbyInfrastructure.sort((a, b) => a.distanceMeters - b.distanceMeters);

  // 6. Build chronological layers ordered oldest -> newest + explicit coverageGaps
  const sortedEpochs = [...dataset.epochs].sort((a, b) => a.year - b.year);
  const coverageGaps: SpatialCoverageGap[] = [];
  const chronologicalLayers: SpatialXRayEpochLayer[] = [];

  for (const epoch of sortedEpochs) {
    const epochCoverage = dataset.coveragePolygons.filter((c) => c.epochId === epoch.id);
    const coveringPolys = epochCoverage.filter((c) => pointInPolygon(point, c.geometry));
    const isCovered = coveringPolys.length > 0;

    if (!isCovered) {
      coverageGaps.push({
        epochId: epoch.id,
        year: epoch.year,
        label: epoch.label,
        reason: `Coordinate falls outside georeferenced archival coverage for ${epoch.label} (${epoch.year}).`,
      });
    }

    const epochObsHits: SpatialXRayObservationHit[] = [];
    const layerStructIds = new Set<string>();
    const layerStructures: Structure[] = [];

    for (const obs of activeObservations) {
      if (obs.epochId !== epoch.id) continue;
      const dist = distanceToObservationGeometry(point, obs, origin);
      const effectiveRadius = Math.max(radiusMeters, obs.positionalUncertaintyMeters);
      if (dist <= effectiveRadius) {
        const structure = obs.entityType === "structure" ? structureById.get(obs.entityId) : undefined;
        const place =
          obs.entityType === "place"
            ? placeById.get(obs.entityId)
            : structure
              ? placeById.get(structure.placeId)
              : undefined;
        epochObsHits.push({
          observation: obs,
          structure,
          place,
          distanceMeters: dist,
          hitKind: dist === 0 ? "direct_hit" : "uncertainty_radius",
        });
        if (structure && !layerStructIds.has(structure.id)) {
          layerStructIds.add(structure.id);
          layerStructures.push(structure);
        }
      }
    }

    // Also include structures with footprintObservations in this epoch that weren't in top-level hits
    for (const { structure } of matchingStructures) {
      if (layerStructIds.has(structure.id)) continue;
      const fo = structure.footprintObservations.find((f) => f.epochId === epoch.id);
      if (fo) {
        const dist = distancePointToPolygonMeters(point, fo.geometry, origin);
        if (dist <= Math.max(radiusMeters, fo.positionalUncertaintyMeters)) {
          layerStructIds.add(structure.id);
          layerStructures.push(structure);
        }
      }
    }

    const layerOccupancies = occupancies.filter((entry) =>
      occupancyMatchesYear(entry.occupancy, epoch.year),
    );
    const layerEvents = events.filter(
      (evt) => evt.year === epoch.year || (evt.endYear !== undefined && evt.endYear !== null && epoch.year >= evt.year && epoch.year <= evt.endYear),
    );

    let gapDisclosure: string | null = null;
    if (!isCovered) {
      gapDisclosure = `No georeferenced archival map coverage at this coordinate for ${epoch.year} (${epoch.label}) — absence of structures does not indicate vacant land.`;
    } else if (layerStructures.length === 0 && epochObsHits.length === 0) {
      gapDisclosure = `Location lies within ${epoch.year} archival coverage with no documented structure footprint at this coordinate.`;
    }

    chronologicalLayers.push({
      epoch,
      isCovered,
      coveragePolygons: coveringPolys,
      observations: epochObsHits,
      structures: layerStructures,
      occupancies: layerOccupancies,
      events: layerEvents,
      gapDisclosure,
    });
  }

  // 7. Contemporary context summary
  const survivingStructures = matchingStructures
    .map((m) => m.structure)
    .filter((s) => s.status === "surviving" || s.status === "altered");

  const contemporarySummary =
    matchedPlaces.length > 0
      ? matchedPlaces.map((m) => `${m.place.name}: ${m.place.contemporaryContext}`).join(" ")
      : "No catalogued contemporary parcel matches this coordinate within the search radius.";

  const hasHistoricalEvidence =
    matchedPlaces.length > 0 ||
    matchingStructures.length > 0 ||
    chronologicalLayers.some((l) => l.observations.length > 0) ||
    nearbyInfrastructure.length > 0;

  let disclosureNote: string;
  if (!hasHistoricalEvidence) {
    disclosureNote = `No documented historical structures, parcels, or observations were found within ${radiusMeters} m of [${point[0].toFixed(5)}, ${point[1].toFixed(5)}]. ${coverageGaps.length} of ${sortedEpochs.length} epochs lack archival coverage at this coordinate.`;
  } else if (coverageGaps.length > 0) {
    disclosureNote = `Found ${matchingStructures.length} documented structure(s) across ${matchedPlaces.length} place(s); ${coverageGaps.length} epoch(s) lack mapped coverage at this coordinate (${coverageGaps.map((g) => g.year).join(", ")}).`;
  } else {
    disclosureNote = `Found ${matchingStructures.length} documented structure(s) across ${matchedPlaces.length} place(s) with complete epoch coverage at this coordinate.`;
  }

  return {
    queryPoint: point,
    searchRadiusMeters: radiusMeters,
    contemporaryContext: {
      summary: contemporarySummary,
      matchedPlaces: matchedPlaces.map((m) => m.place),
      survivingStructures,
    },
    matchedPlaces,
    chronologicalLayers,
    matchingStructures,
    occupancies,
    events,
    nearbyPhotographs,
    nearbyInfrastructure,
    coverageGaps,
    hasHistoricalEvidence,
    disclosureNote,
  };
}
