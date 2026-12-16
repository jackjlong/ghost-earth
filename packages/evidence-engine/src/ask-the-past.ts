import type {
  BBox,
  GhostEarthDataset,
  HistoricalClaim,
  HistoricalInfrastructure,
  LonLat,
  Organization,
  Place,
  SourceRecord,
  Structure,
} from "@ghost-earth/domain";
import {
  detectUrbanChange,
  resolveHistoricalAddress,
} from "@ghost-earth/spatial-engine";
import {
  buildLocationSuccession,
  isStructureActiveInYear,
  resolveObservationForYear,
} from "@ghost-earth/temporal-engine";

export type AskThePastIntent =
  | "vanished_structures"
  | "temporal_snapshot"
  | "site_succession"
  | "occupants_businesses"
  | "evidence_provenance"
  | "infrastructure"
  | "urban_change"
  | "entity_lookup"
  | "general_overview";

export interface AskThePastContext {
  selectedYear: number;
  bounds?: BBox;
  selectedPlaceId?: string | null;
}

export interface AskThePastResponse {
  question: string;
  intent: AskThePastIntent;
  resolvedYear: number;
  observationDisclosure: string;
  headline: string;
  paragraphs: string[];
  referencedSources: SourceRecord[];
  highlightedEntityIds: string[];
  matchedClaims: HistoricalClaim[];
  uncertaintyNotes: string[];
  hasEvidenceGap: boolean;
  suggestedFollowUps: string[];
}

function isPointInBBox(coord: LonLat, bbox?: BBox): boolean {
  if (!bbox) return true;
  const [lon, lat] = coord;
  return lon >= bbox[0] && lon <= bbox[2] && lat >= bbox[1] && lat <= bbox[3];
}

function extractYears(question: string): number[] {
  const matches = question.match(/\b(?:18|19|20)\d{2}\b/g);
  if (!matches) return [];
  return Array.from(new Set(matches.map((m) => Number(m)))).sort((a, b) => a - b);
}

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9\s&-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractExplicitStreetPhrase(question: string): string | null {
  const match = question.match(
    /\b(?:on|along|at|near|of)\s+([A-Za-z0-9.\-\s]+?\b(?:street|st|avenue|ave|boulevard|blvd|road|rd|drive|dr|plaza|square))\b/i,
  );
  return match?.[1]?.trim() ?? null;
}

function extractIntersectionPhrase(question: string): string | null {
  const match = question.match(
    /\b(?:on|at|near|corner of)\s+([A-Za-z]+(?:\s+(?:st|street|ave|avenue))?\s*(?:&|and)\s*[A-Za-z]+(?:\s+(?:st|street|ave|avenue))?)\b/i,
  );
  return match?.[1]?.trim() ?? null;
}

function matchesCorridorOrStreet(place: Place, streetQueryNorm: string): boolean {
  const streetCore = streetQueryNorm
    .replace(/\b(street|st|avenue|ave|boulevard|blvd|road|rd|drive|dr)\b/g, "")
    .trim();
  if (streetCore.length < 3) return false;

  const haystack = [
    place.corridor ?? "",
    place.modernAddress ?? "",
    place.name,
    ...place.alternateNames,
    ...place.historicalAddresses.map((a) => `${a.address} ${a.streetName ?? ""}`),
  ]
    .map(normalizeText)
    .join(" ");

  return haystack.includes(streetCore);
}

function matchEntitiesInQuestion(
  dataset: GhostEarthDataset,
  qNorm: string,
): {
  places: Place[];
  structures: Structure[];
  organizations: Organization[];
  infrastructure: HistoricalInfrastructure[];
} {
  const places: Place[] = [];
  const structures: Structure[] = [];
  const organizations: Organization[] = [];
  const infrastructure: HistoricalInfrastructure[] = [];

  for (const p of dataset.places) {
    if (p.reviewStatus === "rejected") continue;
    const names = [p.name, ...p.alternateNames].map(normalizeText).filter((n) => n.length >= 4);
    if (names.some((n) => qNorm.includes(n))) {
      places.push(p);
    }
  }

  for (const s of dataset.structures) {
    if (s.reviewStatus === "rejected") continue;
    const names = [s.name, ...(s.alternateNames ?? [])]
      .map(normalizeText)
      .filter((n) => n.length >= 4);
    // Also match clean base name before parentheses (e.g. "Old Red Courthouse")
    const shortBase = normalizeText(s.name.replace(/\([^)]*\)/g, ""));
    if (shortBase.length >= 4) names.push(shortBase);
    if (names.some((n) => qNorm.includes(n))) {
      structures.push(s);
    }
  }

  for (const o of dataset.organizations) {
    if (o.reviewStatus === "rejected") continue;
    const names = [o.name, ...(o.alternateNames ?? [])]
      .map(normalizeText)
      .filter((n) => n.length >= 4);
    if (names.some((n) => qNorm.includes(n))) {
      organizations.push(o);
    }
  }

  for (const inf of dataset.infrastructure) {
    if (inf.reviewStatus === "rejected") continue;
    const nameNorm = normalizeText(inf.name);
    const words = nameNorm.split(" ").filter((w) => w.length >= 4);
    if (
      qNorm.includes(nameNorm) ||
      (inf.operator && qNorm.includes(normalizeText(inf.operator))) ||
      (words.length >= 2 && words.filter((w) => qNorm.includes(w)).length >= 2)
    ) {
      infrastructure.push(inf);
    }
  }

  return { places, structures, organizations, infrastructure };
}

function classifyIntent(
  qNorm: string,
  years: readonly number[],
  hasDirectEntityMatch: boolean,
): AskThePastIntent {
  if (
    years.length >= 2 &&
    /\b(change|changed|compare|between|from|transform|evolution|growth|loss|vs|versus)\b/.test(qNorm)
  ) {
    return "urban_change";
  }
  if (/\b(evidence|source|sources|proof|prove|support|supports|citation|how do we know|sanborn proof)\b/.test(qNorm)) {
    return "evidence_provenance";
  }
  if (
    /\b(before the current|before the present|before today|before now|stood here before|before this|succession|replaced|previously|used to be|what preceded|stratigraph)\b/.test(
      qNorm,
    )
  ) {
    return "site_succession";
  }
  if (/\b(vanish|vanished|demolish|demolished|lost|gone|torn down|razed|destroyed)\b/.test(qNorm)) {
    return "vanished_structures";
  }
  if (
    /\b(rail|railways?|railroads?|streetcars?|trolleys?|interurbans?|viaducts?|bridges?|rivers?|trinity|levees?|tracks|transit|infrastructure)\b/.test(
      qNorm,
    )
  ) {
    return "infrastructure";
  }
  if (
    /\b(business|businesses|occupant|occupants|occupied|operated|tenant|tenants|merchant|store|stores|company|companies|directory|who operated|who occupied)\b/.test(
      qNorm,
    )
  ) {
    return "occupants_businesses";
  }
  if (
    /\b(what stood|what was|buildings|structures|on this block|in \d{4}|during \d{4})\b/.test(qNorm) ||
    years.length === 1
  ) {
    return "temporal_snapshot";
  }
  if (hasDirectEntityMatch) {
    return "entity_lookup";
  }
  return "general_overview";
}

/**
 * Deterministic, source-grounded natural-language query engine for Ghost Earth.
 * Retrieves strictly from the loaded dataset, attaches inline [sourceId] citations
 * backed by referencedSources, discloses temporal/coverage uncertainty, and never hallucinates.
 */
export function askThePast(
  dataset: GhostEarthDataset,
  question: string,
  context: AskThePastContext,
): AskThePastResponse {
  const sourceById = new Map(dataset.sources.map((s) => [s.id, s]));
  const placeById = new Map(dataset.places.map((p) => [p.id, p]));
  const orgById = new Map(dataset.organizations.map((o) => [o.id, o]));

  const citedSourceIds = new Set<string>();
  const highlightedIds = new Set<string>();
  const matchedClaimMap = new Map<string, HistoricalClaim>();
  const uncertaintyNotes: string[] = [];

  const cite = (sourceIds: readonly string[]): string => {
    const valid = Array.from(new Set(sourceIds)).filter((id) => sourceById.has(id));
    if (valid.length === 0) return "";
    valid.forEach((id) => citedSourceIds.add(id));
    return ` ${valid.map((id) => `[${id}]`).join(" ")}`;
  };

  const collectClaimsForEntities = (entityIds: readonly string[]): HistoricalClaim[] => {
    const idSet = new Set(entityIds);
    const found = dataset.claims.filter(
      (c) => c.reviewStatus !== "rejected" && idSet.has(c.subjectEntityId),
    );
    for (const c of found) {
      matchedClaimMap.set(c.id, c);
    }
    return found;
  };

  const qNorm = normalizeText(question);
  const years = extractYears(question);
  const requestedYear = years.length === 1 ? years[0]! : context.selectedYear;
  const obsResolution = resolveObservationForYear(dataset.epochs, requestedYear);
  const resolvedYear = obsResolution.observationYear ?? requestedYear;

  if (!obsResolution.isExactMatch && obsResolution.matchedEpoch) {
    uncertaintyNotes.push(obsResolution.disclosureText);
  }
  if (!obsResolution.isWithinObservedSpan && obsResolution.matchedEpoch) {
    uncertaintyNotes.push(
      `Requested year ${requestedYear} falls outside the dataset's observed epoch span (${dataset.epochs.map((e) => e.year).sort((a, b) => a - b)[0]}–${dataset.epochs.map((e) => e.year).sort((a, b) => b - a)[0]}).`,
    );
  }

  // Entity, street, intersection, and address detection
  const directMatches = matchEntitiesInQuestion(dataset, qNorm);
  const streetPhrase = extractExplicitStreetPhrase(question);
  const intersectionPhrase = extractIntersectionPhrase(question);
  const addressRes = streetPhrase
    ? resolveHistoricalAddress(dataset, streetPhrase)
    : intersectionPhrase
      ? resolveHistoricalAddress(dataset, intersectionPhrase)
      : null;

  let corridorMatchedPlaces: Place[] = [];
  if (streetPhrase) {
    const streetNorm = normalizeText(streetPhrase);
    corridorMatchedPlaces = dataset.places.filter(
      (p) => p.reviewStatus !== "rejected" && matchesCorridorOrStreet(p, streetNorm),
    );
  }
  if (addressRes && addressRes.matches.length > 0) {
    for (const m of addressRes.matches) {
      if (!corridorMatchedPlaces.some((p) => p.id === m.place.id)) {
        corridorMatchedPlaces.push(m.place);
      }
    }
  }

  // Anti-hallucination guard: if user named an explicit street/corridor that matches NOTHING in the dataset,
  // refuse cleanly instead of substituting unrelated places!
  const hasDirectEntityMatch =
    directMatches.places.length > 0 ||
    directMatches.structures.length > 0 ||
    directMatches.organizations.length > 0 ||
    directMatches.infrastructure.length > 0 ||
    corridorMatchedPlaces.length > 0;

  const intent = classifyIntent(qNorm, years, hasDirectEntityMatch);

  if (
    streetPhrase &&
    corridorMatchedPlaces.length === 0 &&
    directMatches.places.length === 0 &&
    directMatches.structures.length === 0 &&
    intent !== "infrastructure"
  ) {
    return {
      question,
      intent,
      resolvedYear,
      observationDisclosure: obsResolution.disclosureText,
      headline: `No archival evidence found for "${streetPhrase}"`,
      paragraphs: [
        `No documented historical structures, parcels, or archival records in the loaded ${dataset.city.name} dataset match "${streetPhrase}"${years.length > 0 ? ` for ${years.join("–")}` : ""}.`,
        `Absence in this dataset reflects current archival digitization and geographic coverage boundaries rather than historical emptiness.`,
      ],
      referencedSources: [],
      highlightedEntityIds: [],
      matchedClaims: [],
      uncertaintyNotes: Array.from(new Set(uncertaintyNotes)),
      hasEvidenceGap: true,
      suggestedFollowUps: [
        `What buildings vanished along ${dataset.city.historicalCorridors?.[0] ?? "Elm Street"}?`,
        `How did downtown change between ${dataset.epochs[0]?.year ?? 1885} and ${dataset.epochs[dataset.epochs.length - 1]?.year ?? 2025}?`,
      ],
    };
  }

  // Scope candidate places/structures (corridor/direct match > selectedPlace corridor > selectedPlaceId > viewport bounds > all)
  const selectedPlace = context.selectedPlaceId ? (placeById.get(context.selectedPlaceId) ?? null) : null;
  const scopedPlaces: Place[] = (() => {
    if (corridorMatchedPlaces.length > 0) return corridorMatchedPlaces;
    if (directMatches.places.length > 0) return directMatches.places;
    if (directMatches.structures.length > 0) {
      return directMatches.structures
        .map((s) => placeById.get(s.placeId))
        .filter((p): p is Place => Boolean(p));
    }
    if (selectedPlace && /\bthis corridor\b/.test(qNorm) && selectedPlace.corridor) {
      const targetCorridor = normalizeText(selectedPlace.corridor);
      const corridorSiblings = dataset.places.filter(
        (p) =>
          p.reviewStatus !== "rejected" &&
          p.corridor !== undefined &&
          normalizeText(p.corridor) === targetCorridor,
      );
      if (corridorSiblings.length > 0) return corridorSiblings;
    }
    if (
      selectedPlace &&
      /\b(here|this site|this block|this building|this parcel|current building|present building)\b/.test(
        qNorm,
      )
    ) {
      return [selectedPlace];
    }
    const inBounds = dataset.places.filter(
      (p) => p.reviewStatus !== "rejected" && isPointInBBox(p.centroid, context.bounds),
    );
    return inBounds;
  })();

  const scopedPlaceIds = new Set(scopedPlaces.map((p) => p.id));
  const activeStructures = dataset.structures.filter((s) => s.reviewStatus !== "rejected");
  const scopedStructures =
    directMatches.structures.length > 0
      ? directMatches.structures
      : activeStructures.filter((s) => scopedPlaceIds.has(s.placeId));

  const paragraphs: string[] = [];
  let headline = "";
  let hasEvidenceGap = false;
  const suggestedFollowUps: string[] = [];

  switch (intent) {
    case "vanished_structures": {
      const vanished = scopedStructures.filter((s) => s.status === "vanished");
      if (vanished.length === 0) {
        hasEvidenceGap = true;
        headline = "No documented vanished structures match this query";
        paragraphs.push(
          `No documented vanished structures were found in the loaded ${dataset.city.name} dataset for the requested area.`,
        );
      } else {
        headline = `${vanished.length} documented vanished structure(s)${streetPhrase ? ` along ${streetPhrase}` : ""}`;
        for (const s of vanished) {
          highlightedIds.add(s.id);
          highlightedIds.add(s.placeId);
          const place = placeById.get(s.placeId);
          collectClaimsForEntities([s.id, s.placeId]);
          const span = s.temporalBounds.displayLabel ?? `${s.temporalBounds.earliestKnown ?? "?"}–${s.temporalBounds.latestPossibleDemolition ?? s.temporalBounds.latestKnown ?? "?"}`;
          paragraphs.push(
            `${s.name} (${span}${place?.modernAddress ? `, ${place.modernAddress}` : ""}): ${s.summary}${s.demolitionNote ? ` ${s.demolitionNote}` : ""}${cite(s.sourceIds)}`,
          );
          if (s.confidence.temporalPrecision === "interval_bounded" || s.confidence.temporalPrecision === "approximate") {
            uncertaintyNotes.push(`${s.name} demolition timing is ${s.confidence.temporalPrecision.replace(/_/g, " ")} (${span}).`);
          }
        }
        suggestedFollowUps.push(`What evidence supports ${vanished[0]!.name}?`);
      }
      break;
    }

    case "site_succession": {
      const targetPlace =
        scopedPlaces[0] ??
        selectedPlace ??
        (directMatches.structures[0] ? placeById.get(directMatches.structures[0].placeId) ?? null : null);

      if (!targetPlace) {
        hasEvidenceGap = true;
        headline = "Select a site or name a landmark to inspect succession";
        paragraphs.push(
          `No specific parcel or landmark was identified in the question or map selection to build a site succession chain.`,
        );
      } else {
        const succession = buildLocationSuccession(dataset, targetPlace.id);
        if (!succession) {
          hasEvidenceGap = true;
          headline = `No succession records for ${targetPlace.name}`;
          paragraphs.push(`No documented succession states are available for ${targetPlace.name}.`);
        } else {
          highlightedIds.add(targetPlace.id);
          headline = `Site succession at ${targetPlace.name}`;
          for (const step of succession.steps) {
            if (step.entityId) highlightedIds.add(step.entityId);
            if (step.isGap) {
              uncertaintyNotes.push(`${step.title}: ${step.summary}`);
              paragraphs.push(`${step.title}: ${step.summary}`);
            } else {
              paragraphs.push(
                `${step.title} (${step.dateLabel}): ${step.summary}${cite(step.sourceIds)}`,
              );
            }
          }
          collectClaimsForEntities(Array.from(highlightedIds));
          suggestedFollowUps.push(`What evidence supports ${targetPlace.name}?`);
        }
      }
      break;
    }

    case "occupants_businesses": {
      const targetOrgIds = new Set(directMatches.organizations.map((o) => o.id));
      const matchingOccupancies = dataset.occupancies.filter(
        (occ) =>
          occ.reviewStatus !== "rejected" &&
          (targetOrgIds.has(occ.organizationId) ||
            scopedPlaceIds.has(occ.placeId) ||
            (occ.structureId ? scopedStructures.some((s) => s.id === occ.structureId) : false)),
      );

      if (matchingOccupancies.length === 0) {
        hasEvidenceGap = true;
        headline = "No documented businesses or occupants match this query";
        paragraphs.push(
          `No digitized city directory or archival occupancy records in the loaded dataset match the requested location or organization.`,
        );
      } else {
        headline = `${matchingOccupancies.length} documented occupancy record(s)`;
        for (const occ of matchingOccupancies) {
          const org = orgById.get(occ.organizationId);
          const place = placeById.get(occ.placeId);
          highlightedIds.add(occ.placeId);
          if (occ.structureId) highlightedIds.add(occ.structureId);
          if (org) highlightedIds.add(org.id);
          collectClaimsForEntities([occ.organizationId, occ.placeId, ...(occ.structureId ? [occ.structureId] : [])]);
          const span = `${occ.temporalBounds.earliestKnown ?? "?"}–${occ.temporalBounds.latestKnown ?? "?"}`;
          paragraphs.push(
            `${org?.name ?? occ.organizationId} operated as ${occ.role.replace(/_/g, " ")} at ${place?.name ?? occ.placeId}${occ.addressAsRecorded ? ` (recorded as ${occ.addressAsRecorded})` : ""} (${span}).${occ.summary ? ` ${occ.summary}` : ""}${cite(occ.sourceIds)}`,
          );
        }
      }
      break;
    }

    case "evidence_provenance": {
      const targetIds = new Set<string>();
      directMatches.structures.forEach((s) => {
        targetIds.add(s.id);
        targetIds.add(s.placeId);
      });
      directMatches.places.forEach((p) => targetIds.add(p.id));
      directMatches.organizations.forEach((o) => targetIds.add(o.id));
      if (targetIds.size === 0 && selectedPlace) {
        targetIds.add(selectedPlace.id);
        activeStructures
          .filter((s) => s.placeId === selectedPlace.id)
          .forEach((s) => targetIds.add(s.id));
      }

      const claims = collectClaimsForEntities(Array.from(targetIds));
      const obsList = dataset.observations.filter(
        (o) => o.reviewStatus !== "rejected" && targetIds.has(o.entityId),
      );
      const photos = dataset.photographs.filter(
        (p) => p.reviewStatus !== "rejected" && p.relatedEntityIds.some((id) => targetIds.has(id)),
      );

      if (claims.length === 0 && obsList.length === 0 && photos.length === 0) {
        hasEvidenceGap = true;
        headline = "No provenance claims found for the requested subject";
        paragraphs.push(
          `No documented archival claims, map observations, or photographs in the loaded dataset match that subject.`,
        );
      } else {
        targetIds.forEach((id) => highlightedIds.add(id));
        headline = `Archival evidence (${claims.length} claim(s), ${obsList.length} map observation(s), ${photos.length} photograph(s))`;
        for (const claim of claims) {
          const cropNote = claim.evidenceRegion
            ? ` Visual crop verified on sheet ${claim.evidenceRegion.sheetId} (${claim.evidenceRegion.width}×${claim.evidenceRegion.height} px).`
            : "";
          paragraphs.push(`${claim.statement}${cropNote}${cite(claim.sourceIds)}`);
        }
        for (const photo of photos) {
          paragraphs.push(
            `Archival photograph "${photo.title}" (${photo.dateLabel}, ${photo.institution}): ${photo.subject}${cite([photo.sourceId])}`,
          );
        }
      }
      break;
    }

    case "infrastructure": {
      const activeInfra = dataset.infrastructure.filter((i) => i.reviewStatus !== "rejected");
      const wantsRail = /\b(rail|railways?|railroads?|tracks)\b/.test(qNorm);
      const wantsStreetcar = /\b(streetcars?|trolleys?|interurbans?|transit)\b/.test(qNorm);
      const wantsRiver = /\b(rivers?|trinity|levees?|flood)\b/.test(qNorm);
      const wantsBridge = /\b(viaducts?|bridges?)\b/.test(qNorm);
      const hasSpecificCategory = wantsRail || wantsStreetcar || wantsRiver || wantsBridge;

      const byId = new Map<string, HistoricalInfrastructure>();
      for (const inf of directMatches.infrastructure) {
        byId.set(inf.id, inf);
      }
      for (const inf of activeInfra) {
        if (!hasSpecificCategory && directMatches.infrastructure.length === 0) {
          byId.set(inf.id, inf);
          continue;
        }
        if (wantsRail && inf.infrastructureType === "railway") byId.set(inf.id, inf);
        if (
          wantsStreetcar &&
          (inf.infrastructureType === "streetcar" || inf.infrastructureType === "interurban")
        ) {
          byId.set(inf.id, inf);
        }
        if (
          wantsRiver &&
          (inf.infrastructureType === "river_channel" || inf.infrastructureType === "levee")
        ) {
          byId.set(inf.id, inf);
        }
        if (
          wantsBridge &&
          (inf.infrastructureType === "viaduct" || inf.infrastructureType === "bridge")
        ) {
          byId.set(inf.id, inf);
        }
      }
      const filtered = Array.from(byId.values());

      if (filtered.length === 0) {
        hasEvidenceGap = true;
        headline = "No documented historical infrastructure matches this query";
        paragraphs.push(`No digitized railway, streetcar, viaduct, or river channel features match this query.`);
      } else {
        headline = `${filtered.length} documented historical infrastructure corridor(s)`;
        for (const inf of filtered) {
          highlightedIds.add(inf.id);
          collectClaimsForEntities([inf.id]);
          paragraphs.push(
            `${inf.name} (${inf.infrastructureType.replace(/_/g, " ")}, status: ${inf.status}): ${inf.summary}${cite(inf.sourceIds)}`,
          );
        }
      }
      break;
    }

    case "urban_change": {
      const fromYear = years[0] ?? dataset.epochs[0]?.year ?? 1885;
      const toYear = years[years.length - 1] ?? context.selectedYear;
      const report = detectUrbanChange(dataset, fromYear, toYear);

      if (report.items.length === 0) {
        hasEvidenceGap = true;
        headline = `No comparable footprints between ${fromYear} and ${toYear}`;
        paragraphs.push(
          `The loaded dataset does not contain comparable building footprints between ${fromYear} and ${toYear}.`,
        );
      } else {
        headline = `Urban change in ${dataset.city.name}: ${report.fromObservationYear ?? fromYear} → ${report.toObservationYear ?? toYear}`;
        const epochSources = [
          ...(dataset.epochs.find((e) => e.id === report.fromEpochId)?.primarySourceIds ?? []),
          ...(dataset.epochs.find((e) => e.id === report.toEpochId)?.primarySourceIds ?? []),
        ];
        paragraphs.push(
          `Across ${report.summary.comparableFootprintCount} comparable footprint(s): ${report.summary.constructed} constructed, ${report.summary.demolished} demolished, ${report.summary.expanded} expanded, ${report.summary.reduced} reduced, ${report.summary.use_changed} use-changed, and ${report.summary.persisting} persisting (net built footprint delta: ${Math.round(report.summary.netBuiltAreaDeltaM2)} m²).${cite(epochSources)}`,
        );

        const notable = report.items
          .filter((i) => i.classification !== "persisting")
          .slice(0, 6);
        for (const item of notable) {
          highlightedIds.add(item.structureId);
          highlightedIds.add(item.placeId);
          const s = dataset.structures.find((st) => st.id === item.structureId);
          paragraphs.push(
            `${item.name} [${item.classification.replace(/_/g, " ")}]: ${item.explanation}${s ? cite(s.sourceIds) : ""}`,
          );
        }

        uncertaintyNotes.push(report.coverageNote);
      }
      break;
    }

    case "temporal_snapshot":
    case "entity_lookup":
    case "general_overview":
    default: {
      // Evaluate which scoped structures were standing in requestedYear (or nearest observation year if within span)
      const evalYear = obsResolution.isWithinObservedSpan ? resolvedYear : requestedYear;
      const standing = scopedStructures.filter((s) => {
        const state = isStructureActiveInYear(s, evalYear);
        return state === "documented_present" || state === "inferred_present";
      });

      if (standing.length === 0) {
        hasEvidenceGap = true;
        headline = `No documented structures found for ${requestedYear}`;
        paragraphs.push(
          `No documented structures in the loaded ${dataset.city.name} dataset are recorded as standing in ${requestedYear}${streetPhrase ? ` along ${streetPhrase}` : ""}.`,
        );
      } else {
        headline = `${standing.length} documented structure(s) in ${obsResolution.isExactMatch ? requestedYear : `${resolvedYear} (nearest to ${requestedYear})`}${streetPhrase ? ` along ${streetPhrase}` : ""}`;
        for (const s of standing) {
          highlightedIds.add(s.id);
          highlightedIds.add(s.placeId);
          const place = placeById.get(s.placeId);
          collectClaimsForEntities([s.id, s.placeId]);
          const state = isStructureActiveInYear(s, evalYear);
          const stateTag = state === "inferred_present" ? " [inferred continuity]" : "";
          paragraphs.push(
            `${s.name}${stateTag} (${s.stories ? `${s.stories} stories, ` : ""}${s.primaryUseCategory}${place?.modernAddress ? `, ${place.modernAddress}` : ""}): ${s.summary}${cite(s.sourceIds)}`,
          );
        }
        suggestedFollowUps.push(`What stood at ${standing[0]!.name} before or after ${resolvedYear}?`);
      }
      break;
    }
  }

  const referencedSources = Array.from(citedSourceIds)
    .map((id) => sourceById.get(id))
    .filter((s): s is SourceRecord => Boolean(s));

  return {
    question,
    intent,
    resolvedYear,
    observationDisclosure: obsResolution.disclosureText,
    headline,
    paragraphs,
    referencedSources,
    highlightedEntityIds: Array.from(highlightedIds),
    matchedClaims: Array.from(matchedClaimMap.values()),
    uncertaintyNotes: Array.from(new Set(uncertaintyNotes)),
    hasEvidenceGap,
    suggestedFollowUps,
  };
}
