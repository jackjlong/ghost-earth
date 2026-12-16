import type {
  GhostEarthDataset,
  Place,
  SpatialPrecision,
  StreetRenameRecord,
  Structure,
} from "@ghost-earth/domain";

export type AddressMatchKind =
  | "exact_modern"
  | "exact_historical"
  | "street_rename"
  | "block_match"
  | "intersection_match"
  | "name_match"
  | "partial_corridor";

export interface AddressMatch {
  place: Place;
  structure?: Structure;
  matchedAddress: string;
  matchKind: AddressMatchKind;
  certainty: SpatialPrecision;
  score: number;
  disclosure: string;
  sourceIds: string[];
}

export interface AddressResolutionResult {
  query: string;
  normalizedQuery: string;
  matches: AddressMatch[];
  appliedRenames: StreetRenameRecord[];
  disclosureNote: string;
}

const STREET_ABBREVIATIONS: ReadonlyArray<[RegExp, string]> = [
  [/\bstreet\b/g, "st"],
  [/\bavenue\b/g, "ave"],
  [/\bboulevard\b/g, "blvd"],
  [/\broad\b/g, "rd"],
  [/\bdrive\b/g, "dr"],
  [/\blane\b/g, "ln"],
  [/\bplace\b/g, "pl"],
  [/\bsquare\b/g, "sq"],
  [/\bblock\b/g, "blk"],
  [/\bnorth\b/g, "n"],
  [/\bsouth\b/g, "s"],
  [/\beast\b/g, "e"],
  [/\bwest\b/g, "w"],
  [/\band\b/g, "&"],
];

function normalizeAddressString(input: string): string {
  let s = input
    .toLowerCase()
    .replace(/[.,]/g, " ")
    .replace(/[–—]/g, "-")
    .replace(/\s*&\s*/g, " & ")
    .replace(/\s+/g, " ")
    .trim();

  for (const [pattern, replacement] of STREET_ABBREVIATIONS) {
    s = s.replace(pattern, replacement);
  }
  return s.replace(/\s+/g, " ").trim();
}

function tokenize(norm: string): string[] {
  return norm
    .split(/[\s&/-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && t !== "of" && t !== "the" && t !== "at" && t !== "near");
}

function extractBlockNumber(norm: string): string | null {
  const m = norm.match(/\bblk\s+(\d+[a-z]?)\b/);
  return m?.[1] ?? null;
}

function extractLeadingHouseNumber(norm: string): string | null {
  const m = norm.match(/^(\d+)(?:-\d+)?\b/);
  return m?.[1] ?? null;
}

/**
 * Resolves modern and historical Dallas street addresses (including pre-1911 renumberings,
 * block numbers, intersections, and documented street renames) into matched places/structures
 * with explicit certainty disclosure.
 */
export function resolveHistoricalAddress(
  dataset: GhostEarthDataset,
  query: string,
): AddressResolutionResult {
  const trimmed = query.trim();
  const normalizedQuery = normalizeAddressString(trimmed);

  if (normalizedQuery.length === 0) {
    return {
      query,
      normalizedQuery,
      matches: [],
      appliedRenames: [],
      disclosureNote: "Empty address query.",
    };
  }

  // Apply documented street renames from dataset.city.streetRenameNotes
  const appliedRenames: StreetRenameRecord[] = [];
  const queryVariants: Array<{ norm: string; rename?: StreetRenameRecord }> = [
    { norm: normalizedQuery },
  ];

  for (const rename of dataset.city.streetRenameNotes ?? []) {
    const histNorm = normalizeAddressString(rename.historicalName);
    const modNorm = normalizeAddressString(rename.modernName);
    const histCore = histNorm.replace(/\b(st|ave|blvd|rd|dr)\b/g, "").trim();
    const modCore = modNorm.replace(/\b(st|ave|blvd|rd|dr)\b/g, "").trim();

    if (histNorm && normalizedQuery.includes(histNorm)) {
      appliedRenames.push(rename);
      queryVariants.push({
        norm: normalizedQuery.replace(histNorm, modNorm),
        rename,
      });
    } else if (histCore.length >= 3 && normalizedQuery.includes(histCore)) {
      appliedRenames.push(rename);
      queryVariants.push({
        norm: normalizedQuery.replace(histCore, modCore),
        rename,
      });
    }
  }

  const activePlaces = dataset.places.filter((p) => p.reviewStatus !== "rejected");
  const activeStructures = dataset.structures.filter((s) => s.reviewStatus !== "rejected");
  const structuresByPlace = new Map<string, Structure[]>();
  for (const s of activeStructures) {
    const list = structuresByPlace.get(s.placeId) ?? [];
    list.push(s);
    structuresByPlace.set(s.placeId, list);
  }

  const bestByPlaceId = new Map<string, AddressMatch>();

  const consider = (candidate: AddressMatch): void => {
    const existing = bestByPlaceId.get(candidate.place.id);
    if (!existing || candidate.score > existing.score) {
      bestByPlaceId.set(candidate.place.id, candidate);
    }
  };

  for (const variant of queryVariants) {
    const qNorm = variant.norm;
    const qTokens = tokenize(qNorm);
    const qBlock = extractBlockNumber(qNorm);
    const qHouse = extractLeadingHouseNumber(qNorm);
    const isIntersectionQuery = qNorm.includes("&");
    const isRenamed = Boolean(variant.rename);

    for (const place of activePlaces) {
      const primaryStruct = structuresByPlace.get(place.id)?.[0];

      // 1. Modern address check
      if (place.modernAddress) {
        const modNorm = normalizeAddressString(place.modernAddress);
        if (modNorm === qNorm) {
          consider({
            place,
            structure: primaryStruct,
            matchedAddress: place.modernAddress,
            matchKind: isRenamed ? "street_rename" : "exact_modern",
            certainty: place.confidence.spatialPrecision,
            score: isRenamed ? 96 : 100,
            disclosure: isRenamed
              ? `Matched via documented street rename (${variant.rename!.historicalName} → ${variant.rename!.modernName}) to modern address "${place.modernAddress}".`
              : `Exact match to documented modern address "${place.modernAddress}".`,
            sourceIds: [...place.sourceIds, ...(variant.rename?.sourceId ? [variant.rename.sourceId] : [])],
          });
        }
      }

      // 2. Historical address records
      for (const hist of place.historicalAddresses) {
        const histNorm = normalizeAddressString(hist.address);
        const histBlockNorm = hist.blockNumber ? normalizeAddressString(hist.blockNumber) : null;
        const histBlockNum = histBlockNorm ? extractBlockNumber(histBlockNorm) : null;

        if (histNorm === qNorm) {
          consider({
            place,
            structure: primaryStruct,
            matchedAddress: hist.address,
            matchKind: isRenamed ? "street_rename" : "exact_historical",
            certainty: place.confidence.spatialPrecision,
            score: isRenamed ? 95 : 99,
            disclosure: isRenamed
              ? `Matched via documented street rename (${variant.rename!.historicalName} → ${variant.rename!.modernName}) to historical address "${hist.address}".`
              : `Exact match to documented historical address "${hist.address}"${hist.notes ? ` (${hist.notes})` : ""}.`,
            sourceIds: Array.from(
              new Set([
                ...place.sourceIds,
                ...(hist.sourceId ? [hist.sourceId] : []),
                ...(variant.rename?.sourceId ? [variant.rename.sourceId] : []),
              ]),
            ),
          });
          continue;
        }

        // Block number match (e.g. "Block 76" or "1200 block of Elm")
        if (qBlock && histBlockNum && qBlock === histBlockNum) {
          consider({
            place,
            structure: primaryStruct,
            matchedAddress: `${hist.blockNumber} (${hist.address})`,
            matchKind: "block_match",
            certainty: "block_approximate",
            score: 88,
            disclosure: `Matched Sanborn/plat block reference "${hist.blockNumber}" at block-level precision.`,
            sourceIds: Array.from(new Set([...place.sourceIds, ...(hist.sourceId ? [hist.sourceId] : [])])),
          });
          continue;
        }

        // Intersection match (e.g. "Commerce & Akard")
        if (isIntersectionQuery && histNorm.includes("&")) {
          const histTokens = new Set(tokenize(histNorm));
          const nonStreetTokens = qTokens.filter((t) => t !== "st" && t !== "ave" && t !== "blvd");
          const overlap = nonStreetTokens.filter((t) => histTokens.has(t));
          if (nonStreetTokens.length >= 2 && overlap.length === nonStreetTokens.length) {
            consider({
              place,
              structure: primaryStruct,
              matchedAddress: hist.address,
              matchKind: "intersection_match",
              certainty: "parcel_verified",
              score: 92,
              disclosure: `Matched documented corner/intersection "${hist.address}".`,
              sourceIds: Array.from(new Set([...place.sourceIds, ...(hist.sourceId ? [hist.sourceId] : [])])),
            });
            continue;
          }
        }

        // House number + street stem match
        if (qHouse && hist.streetName) {
          const streetCore = normalizeAddressString(hist.streetName)
            .replace(/\b(st|ave|blvd|rd|dr)\b/g, "")
            .trim();
          const houseMatches =
            hist.houseNumber === qHouse ||
            histNorm.startsWith(`${qHouse} `) ||
            histNorm.includes(`${qHouse}-`);
          if (houseMatches && streetCore.length >= 3 && qNorm.includes(streetCore)) {
            consider({
              place,
              structure: primaryStruct,
              matchedAddress: hist.address,
              matchKind: isRenamed ? "street_rename" : "exact_historical",
              certainty: place.confidence.spatialPrecision,
              score: isRenamed ? 91 : 94,
              disclosure: isRenamed
                ? `Matched house number and renamed street (${variant.rename!.historicalName} → ${variant.rename!.modernName}) to "${hist.address}".`
                : `Matched house number and street to historical address "${hist.address}".`,
              sourceIds: Array.from(new Set([...place.sourceIds, ...(hist.sourceId ? [hist.sourceId] : [])])),
            });
          }
        }
      }

      // 3. Place / alternate name match
      const nameCandidates = [place.name, ...place.alternateNames];
      for (const candidateName of nameCandidates) {
        const nameNorm = normalizeAddressString(candidateName);
        if (nameNorm === qNorm || (qNorm.length >= 4 && nameNorm.includes(qNorm))) {
          consider({
            place,
            structure: primaryStruct,
            matchedAddress: place.modernAddress ?? candidateName,
            matchKind: "name_match",
            certainty: place.confidence.spatialPrecision,
            score: nameNorm === qNorm ? 90 : 75,
            disclosure: `Matched place name "${candidateName}".`,
            sourceIds: [...place.sourceIds],
          });
        }
      }

      // 4. Corridor fallback (only when query explicitly mentions corridor without conflicting house number)
      if (!qHouse && place.corridor) {
        const corrNorm = normalizeAddressString(place.corridor);
        const corrCore = corrNorm.replace(/\b(st|ave|blvd|rd|dr)\b/g, "").trim();
        if (corrCore.length >= 3 && (qNorm === corrNorm || qNorm === corrCore)) {
          consider({
            place,
            structure: primaryStruct,
            matchedAddress: place.modernAddress ?? place.corridor,
            matchKind: "partial_corridor",
            certainty: "corridor_approximate",
            score: 60,
            disclosure: `Corridor-level match along ${place.corridor}; verify exact parcel or block number.`,
            sourceIds: [...place.sourceIds],
          });
        }
      }
    }

    // 5. Occupancy addressAsRecorded fallback
    for (const occ of dataset.occupancies) {
      if (occ.reviewStatus === "rejected" || !occ.addressAsRecorded) continue;
      const recNorm = normalizeAddressString(occ.addressAsRecorded);
      if (recNorm === qNorm) {
        const place = activePlaces.find((p) => p.id === occ.placeId);
        if (place) {
          const struct = occ.structureId
            ? activeStructures.find((s) => s.id === occ.structureId)
            : structuresByPlace.get(place.id)?.[0];
          consider({
            place,
            structure: struct,
            matchedAddress: occ.addressAsRecorded,
            matchKind: isRenamed ? "street_rename" : "exact_historical",
            certainty: occ.confidence.spatialPrecision,
            score: isRenamed ? 93 : 97,
            disclosure: `Matched directory occupancy address "${occ.addressAsRecorded}".`,
            sourceIds: [...occ.sourceIds],
          });
        }
      }
    }
  }

  const matches = Array.from(bestByPlaceId.values()).sort((a, b) => b.score - a.score);

  const disclosureNote =
    matches.length === 0
      ? `No documented historical or modern address in ${dataset.city.name} matches "${trimmed}".`
      : appliedRenames.length > 0
        ? `Resolved "${trimmed}" using documented street rename(s) (${appliedRenames.map((r) => `${r.historicalName} → ${r.modernName}`).join("; ")}) to ${matches.length} candidate place(s).`
        : `Resolved "${trimmed}" to ${matches.length} documented place(s) (top match: ${matches[0]!.place.name}, certainty: ${matches[0]!.certainty}).`;

  return {
    query,
    normalizedQuery,
    matches,
    appliedRenames,
    disclosureNote,
  };
}
