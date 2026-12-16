import type {
  GhostEarthDataset,
  HistoricalClaim,
  HistoricalMapSheet,
  PixelCropBox,
  SourceRecord,
} from "@ghost-earth/domain";

export interface NormalizedPixelCropBox {
  xNorm: number;
  yNorm: number;
  widthNorm: number;
  heightNorm: number;
}

export interface EvidenceLensTarget {
  claim: HistoricalClaim;
  sources: SourceRecord[];
  primarySource: SourceRecord | null;
  mapSheet: HistoricalMapSheet | null;
  cropBox: PixelCropBox | null;
  normalizedCropBox: NormalizedPixelCropBox | null;
  caption: string | null;
  sourceOfCrop: "claim_evidence_region" | "observation_evidence_ref" | "none";
  hasVisualEvidence: boolean;
  disclosureNote: string;
}

/**
 * Resolves the exact originating archival source, georeferenced map sheet,
 * and pixel crop coordinates supporting a HistoricalClaim for the Evidence Lens viewer.
 */
export function getEvidenceLensTarget(
  dataset: GhostEarthDataset,
  claimId: string,
): EvidenceLensTarget | null {
  const claim = dataset.claims.find((c) => c.id === claimId);
  if (!claim) return null;

  const sourceById = new Map(dataset.sources.map((s) => [s.id, s]));
  const sheetById = new Map(dataset.mapSheets.map((m) => [m.id, m]));

  const sources = claim.sourceIds
    .map((sid) => sourceById.get(sid))
    .filter((s): s is SourceRecord => Boolean(s));

  // 1. Primary path: claim.evidenceRegion explicitly identifies mapSheet + pixel crop box
  if (claim.evidenceRegion) {
    const region = claim.evidenceRegion;
    const mapSheet = sheetById.get(region.sheetId) ?? null;
    const primarySource =
      (mapSheet ? sourceById.get(mapSheet.sourceId) : undefined) ?? sources[0] ?? null;
    const cropBox: PixelCropBox = {
      x: region.x,
      y: region.y,
      width: region.width,
      height: region.height,
    };
    const normalizedCropBox: NormalizedPixelCropBox | null = mapSheet
      ? {
          xNorm: cropBox.x / mapSheet.imageWidthPx,
          yNorm: cropBox.y / mapSheet.imageHeightPx,
          widthNorm: cropBox.width / mapSheet.imageWidthPx,
          heightNorm: cropBox.height / mapSheet.imageHeightPx,
        }
      : null;

    return {
      claim,
      sources,
      primarySource,
      mapSheet,
      cropBox,
      normalizedCropBox,
      caption: region.caption ?? null,
      sourceOfCrop: "claim_evidence_region",
      hasVisualEvidence: mapSheet !== null,
      disclosureNote: mapSheet
        ? `Grounded on ${mapSheet.title} (${mapSheet.year}) at pixel crop (${cropBox.x}, ${cropBox.y}, ${cropBox.width}×${cropBox.height}).`
        : `Claim defines pixel crop (${cropBox.x}, ${cropBox.y}, ${cropBox.width}×${cropBox.height}), but map sheet '${region.sheetId}' is not loaded.`,
    };
  }

  // 2. Fallback: check matching observations for the same subjectEntityId + shared sourceId with a cropBox
  const claimSourceSet = new Set(claim.sourceIds);
  const matchingObs = dataset.observations.find(
    (obs) =>
      obs.reviewStatus !== "rejected" &&
      obs.entityId === claim.subjectEntityId &&
      obs.evidenceRef.sheetId &&
      obs.evidenceRef.cropBox &&
      (claimSourceSet.has(obs.sourceId) || claimSourceSet.has(obs.evidenceRef.sourceId)),
  );

  if (matchingObs && matchingObs.evidenceRef.sheetId && matchingObs.evidenceRef.cropBox) {
    const mapSheet = sheetById.get(matchingObs.evidenceRef.sheetId) ?? null;
    const primarySource =
      (mapSheet ? sourceById.get(mapSheet.sourceId) : undefined) ?? sources[0] ?? null;
    const cropBox = matchingObs.evidenceRef.cropBox;
    const normalizedCropBox: NormalizedPixelCropBox | null = mapSheet
      ? {
          xNorm: cropBox.x / mapSheet.imageWidthPx,
          yNorm: cropBox.y / mapSheet.imageHeightPx,
          widthNorm: cropBox.width / mapSheet.imageWidthPx,
          heightNorm: cropBox.height / mapSheet.imageHeightPx,
        }
      : null;

    return {
      claim,
      sources,
      primarySource,
      mapSheet,
      cropBox,
      normalizedCropBox,
      caption: matchingObs.evidenceRef.quote ?? null,
      sourceOfCrop: "observation_evidence_ref",
      hasVisualEvidence: mapSheet !== null,
      disclosureNote: mapSheet
        ? `Visual crop resolved from linked observation (${matchingObs.id}) on ${mapSheet.title}.`
        : `Observation references unloaded map sheet '${matchingObs.evidenceRef.sheetId}'.`,
    };
  }

  // 3. Textual / directory / non-raster archival claim
  const primarySource = sources[0] ?? null;
  return {
    claim,
    sources,
    primarySource,
    mapSheet: null,
    cropBox: null,
    normalizedCropBox: null,
    caption: null,
    sourceOfCrop: "none",
    hasVisualEvidence: false,
    disclosureNote: primarySource
      ? `Textual archival claim backed by ${primarySource.title} without a mapped pixel crop region.`
      : "Archival claim without an associated pixel crop region.",
  };
}
