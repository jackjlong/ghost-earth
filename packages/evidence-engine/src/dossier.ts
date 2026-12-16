import type {
  ArchivalPhotograph,
  ConfidenceProfile,
  EvidenceRegion,
  GhostEarthDataset,
  GraphEdge,
  HistoricalClaim,
  HistoricalEvent,
  HistoricalInfrastructure,
  HistoricalMapSheet,
  Observation,
  Occupancy,
  Organization,
  Place,
  ReviewStatus,
  SourceRecord,
  Structure,
} from "@ghost-earth/domain";
import { buildLocationSuccession, type LocationSuccession } from "@ghost-earth/temporal-engine";
import { getEvidenceLensTarget, type EvidenceLensTarget } from "./evidence-lens.js";
import { buildLineageGraph, type LineageGraphNode } from "./lineage-graph.js";

export type DossierEntityType =
  | "place"
  | "structure"
  | "organization"
  | "event"
  | "infrastructure";

export interface DossierOccupancyEntry {
  occupancy: Occupancy;
  organization: Organization | null;
  structure: Structure | null;
}

export interface DossierClaimEntry {
  claim: HistoricalClaim;
  sources: SourceRecord[];
  evidenceLensTarget: EvidenceLensTarget | null;
}

export interface DossierEvidenceRegionEntry {
  claimId: string;
  statement: string;
  region: EvidenceRegion;
  mapSheet: HistoricalMapSheet | null;
  source: SourceRecord | null;
}

export interface EntityDossier {
  entityId: string;
  entityType: DossierEntityType;
  title: string;
  subtitle?: string;
  summary: string;
  place: Place | null;
  structures: Structure[];
  primaryStructure: Structure | null;
  organization: Organization | null;
  infrastructure: HistoricalInfrastructure | null;
  occupancies: DossierOccupancyEntry[];
  events: HistoricalEvent[];
  claims: DossierClaimEntry[];
  sources: SourceRecord[];
  evidenceRegions: DossierEvidenceRegionEntry[];
  observations: Observation[];
  photographs: ArchivalPhotograph[];
  relatedNeighbors: LineageGraphNode[];
  relatedEdges: GraphEdge[];
  succession: LocationSuccession | null;
  confidence: ConfidenceProfile | null;
  reviewStatus: ReviewStatus | null;
  uncertaintyNotes: string[];
}

function collectUncertaintyNotes(
  confidence: ConfidenceProfile | null,
  claims: readonly DossierClaimEntry[],
  succession: LocationSuccession | null,
): string[] {
  const notes: string[] = [];
  if (confidence) {
    if (confidence.spatialPrecision === "block_approximate" || confidence.spatialPrecision === "corridor_approximate") {
      notes.push(`Spatial precision is ${confidence.spatialPrecision.replace(/_/g, " ")}; exact building footprint boundaries are not verified.`);
    }
    if (confidence.temporalPrecision === "interval_bounded" || confidence.temporalPrecision === "approximate") {
      notes.push(`Temporal bounds are ${confidence.temporalPrecision.replace(/_/g, " ")}; exact construction or demolition year may lie within a documented range.`);
    }
    if (confidence.interpretiveCertainty === "inferred" || confidence.interpretiveCertainty === "conflicted") {
      notes.push(`Interpretive certainty is marked '${confidence.interpretiveCertainty}'.`);
    }
    if (confidence.notes) {
      notes.push(confidence.notes);
    }
  }
  for (const { claim } of claims) {
    if (claim.reviewStatus === "conflicted" || claim.confidence.interpretiveCertainty === "conflicted") {
      notes.push(claim.conflictNote ?? `Claim '${claim.id}' has conflicting archival sources.`);
    }
  }
  if (succession?.hasUndocumentedGaps) {
    notes.push(`Site succession includes ${succession.gapCount} undocumented historical interval(s).`);
  }
  return Array.from(new Set(notes));
}

/**
 * Gathers a complete, source-linked provenance dossier for any Place, Structure,
 * Organization, HistoricalEvent, or HistoricalInfrastructure entity in the dataset.
 */
export function getEntityDossier(
  dataset: GhostEarthDataset,
  entityId: string,
): EntityDossier | null {
  const sourceById = new Map(dataset.sources.map((s) => [s.id, s]));
  const sheetById = new Map(dataset.mapSheets.map((m) => [m.id, m]));
  const placeById = new Map(dataset.places.map((p) => [p.id, p]));
  const structureById = new Map(dataset.structures.map((s) => [s.id, s]));
  const orgById = new Map(dataset.organizations.map((o) => [o.id, o]));

  const placeDirect = placeById.get(entityId) ?? null;
  const structDirect = structureById.get(entityId) ?? null;
  const orgDirect = orgById.get(entityId) ?? null;
  const eventDirect = dataset.events.find((e) => e.id === entityId) ?? null;
  const infraDirect = dataset.infrastructure.find((i) => i.id === entityId) ?? null;

  if (!placeDirect && !structDirect && !orgDirect && !eventDirect && !infraDirect) {
    return null;
  }

  let entityType: DossierEntityType;
  let title: string;
  let subtitle: string | undefined;
  let summary: string;
  let place: Place | null = null;
  let primaryStructure: Structure | null = null;
  let confidence: ConfidenceProfile | null = null;
  let reviewStatus: ReviewStatus | null = null;
  const scopeEntityIds = new Set<string>([entityId]);
  const sourceIdAccumulator = new Set<string>();

  if (structDirect) {
    entityType = "structure";
    title = structDirect.name;
    subtitle = structDirect.architecturalStyle ?? structDirect.primaryUseCategory;
    summary = structDirect.summary;
    primaryStructure = structDirect;
    place = placeById.get(structDirect.placeId) ?? null;
    confidence = structDirect.confidence;
    reviewStatus = structDirect.reviewStatus;
    structDirect.sourceIds.forEach((id) => sourceIdAccumulator.add(id));
    if (place) {
      scopeEntityIds.add(place.id);
      place.sourceIds.forEach((id) => sourceIdAccumulator.add(id));
    }
  } else if (placeDirect) {
    entityType = "place";
    title = placeDirect.name;
    subtitle = placeDirect.modernAddress ?? placeDirect.corridor;
    summary = placeDirect.summary;
    place = placeDirect;
    confidence = placeDirect.confidence;
    reviewStatus = placeDirect.reviewStatus;
    placeDirect.sourceIds.forEach((id) => sourceIdAccumulator.add(id));
  } else if (orgDirect) {
    entityType = "organization";
    title = orgDirect.name;
    subtitle = orgDirect.industry ?? orgDirect.organizationType;
    summary = orgDirect.summary;
    confidence = orgDirect.confidence;
    reviewStatus = orgDirect.reviewStatus;
    orgDirect.sourceIds.forEach((id) => sourceIdAccumulator.add(id));
    const firstOcc = dataset.occupancies.find(
      (o) => o.organizationId === orgDirect.id && o.reviewStatus !== "rejected",
    );
    if (firstOcc) {
      place = placeById.get(firstOcc.placeId) ?? null;
      if (firstOcc.structureId) {
        primaryStructure = structureById.get(firstOcc.structureId) ?? null;
      }
      if (place) scopeEntityIds.add(place.id);
      if (primaryStructure) scopeEntityIds.add(primaryStructure.id);
    }
  } else if (eventDirect) {
    entityType = "event";
    title = eventDirect.title;
    subtitle = eventDirect.dateLabel;
    summary = eventDirect.summary;
    confidence = eventDirect.confidence;
    reviewStatus = eventDirect.reviewStatus;
    eventDirect.sourceIds.forEach((id) => sourceIdAccumulator.add(id));
    if (eventDirect.placeIds[0]) {
      place = placeById.get(eventDirect.placeIds[0]) ?? null;
    }
    if (eventDirect.structureIds[0]) {
      primaryStructure = structureById.get(eventDirect.structureIds[0]) ?? null;
    }
    eventDirect.placeIds.forEach((id) => scopeEntityIds.add(id));
    eventDirect.structureIds.forEach((id) => scopeEntityIds.add(id));
  } else {
    entityType = "infrastructure";
    title = infraDirect!.name;
    subtitle = infraDirect!.infrastructureType.replace(/_/g, " ");
    summary = infraDirect!.summary;
    confidence = infraDirect!.confidence;
    reviewStatus = infraDirect!.reviewStatus;
    infraDirect!.sourceIds.forEach((id) => sourceIdAccumulator.add(id));
    if (infraDirect!.relatedPlaceIds?.[0]) {
      place = placeById.get(infraDirect!.relatedPlaceIds[0]) ?? null;
    }
  }

  // Gather related structures (all structures at place, plus primaryStructure if any)
  const structures: Structure[] = [];
  const seenStructIds = new Set<string>();
  const addStruct = (s: Structure): void => {
    if (s.reviewStatus === "rejected" || seenStructIds.has(s.id)) return;
    seenStructIds.add(s.id);
    structures.push(s);
    scopeEntityIds.add(s.id);
    s.sourceIds.forEach((id) => sourceIdAccumulator.add(id));
  };

  if (primaryStructure) addStruct(primaryStructure);
  if (place) {
    for (const s of dataset.structures) {
      if (s.placeId === place.id) addStruct(s);
    }
  }
  if (!primaryStructure && structures.length > 0) {
    primaryStructure = structures[0]!;
  }

  // Occupancies
  const occupancies: DossierOccupancyEntry[] = dataset.occupancies
    .filter(
      (occ) =>
        occ.reviewStatus !== "rejected" &&
        (occ.organizationId === entityId ||
          scopeEntityIds.has(occ.placeId) ||
          (occ.structureId ? scopeEntityIds.has(occ.structureId) : false)),
    )
    .map((occupancy) => {
      occupancy.sourceIds.forEach((id) => sourceIdAccumulator.add(id));
      const organization = orgById.get(occupancy.organizationId) ?? null;
      if (organization) {
        scopeEntityIds.add(organization.id);
        organization.sourceIds.forEach((id) => sourceIdAccumulator.add(id));
      }
      return {
        occupancy,
        organization,
        structure: occupancy.structureId ? (structureById.get(occupancy.structureId) ?? null) : null,
      };
    });

  // Events
  const events = dataset.events
    .filter(
      (evt) =>
        evt.reviewStatus !== "rejected" &&
        (evt.id === entityId ||
          evt.placeIds.some((pid) => scopeEntityIds.has(pid)) ||
          evt.structureIds.some((sid) => scopeEntityIds.has(sid)) ||
          (evt.organizationIds?.some((oid) => scopeEntityIds.has(oid)) ?? false)),
    )
    .sort((a, b) => a.year - b.year);
  for (const evt of events) {
    evt.sourceIds.forEach((id) => sourceIdAccumulator.add(id));
  }

  // Claims + Evidence Lens Targets + Evidence Crop Regions
  const rawClaims = dataset.claims.filter(
    (c) => c.reviewStatus !== "rejected" && scopeEntityIds.has(c.subjectEntityId),
  );
  const claims: DossierClaimEntry[] = [];
  const evidenceRegions: DossierEvidenceRegionEntry[] = [];

  for (const claim of rawClaims) {
    claim.sourceIds.forEach((id) => sourceIdAccumulator.add(id));
    const claimSources = claim.sourceIds
      .map((sid) => sourceById.get(sid))
      .filter((s): s is SourceRecord => Boolean(s));
    const target = getEvidenceLensTarget(dataset, claim.id);
    claims.push({
      claim,
      sources: claimSources,
      evidenceLensTarget: target,
    });
    if (claim.evidenceRegion) {
      const sheet = sheetById.get(claim.evidenceRegion.sheetId) ?? null;
      const source = sheet ? (sourceById.get(sheet.sourceId) ?? claimSources[0] ?? null) : (claimSources[0] ?? null);
      evidenceRegions.push({
        claimId: claim.id,
        statement: claim.statement,
        region: claim.evidenceRegion,
        mapSheet: sheet,
        source,
      });
    }
  }

  // Observations
  const observations = dataset.observations
    .filter((obs) => obs.reviewStatus !== "rejected" && scopeEntityIds.has(obs.entityId))
    .sort((a, b) => a.observationYear - b.observationYear);
  for (const obs of observations) {
    sourceIdAccumulator.add(obs.sourceId);
  }

  // Archival Photographs
  const photographs = dataset.photographs.filter(
    (p) =>
      p.reviewStatus !== "rejected" &&
      p.relatedEntityIds.some((relId) => scopeEntityIds.has(relId)),
  );
  for (const p of photographs) {
    sourceIdAccumulator.add(p.sourceId);
  }

  // Graph neighborhood & explicit edges
  const lineage = buildLineageGraph(dataset, entityId, 1);
  const relatedNeighbors = lineage.nodes.filter((n) => !n.isCenter);
  const relatedEdges = dataset.edges.filter(
    (e) => e.fromId === entityId || e.toId === entityId,
  );

  // Location succession
  const succession = place ? buildLocationSuccession(dataset, place.id) : null;

  // Deduplicated sources list
  const sources = Array.from(sourceIdAccumulator)
    .map((sid) => sourceById.get(sid))
    .filter((s): s is SourceRecord => Boolean(s));

  const uncertaintyNotes = collectUncertaintyNotes(confidence, claims, succession);

  return {
    entityId,
    entityType,
    title,
    subtitle,
    summary,
    place,
    structures,
    primaryStructure,
    organization: orgDirect,
    infrastructure: infraDirect,
    occupancies,
    events,
    claims,
    sources,
    evidenceRegions,
    observations,
    photographs,
    relatedNeighbors,
    relatedEdges,
    succession,
    confidence,
    reviewStatus,
    uncertaintyNotes,
  };
}
