import type {
  GhostEarthDataset,
  Structure,
} from "@ghost-earth/domain";
import {
  classifyStructureMassing,
  type HeightClass,
} from "../map/structureMassing";

export type PlaceInspectorHonesty = HeightClass;

export interface PlaceInspectorEvidenceImage {
  label: string;
  imageUrl: string;
  year: number | null;
}

export interface PlaceInspectorEvidence {
  before: PlaceInspectorEvidenceImage | null;
  after: PlaceInspectorEvidenceImage | null;
  /** Plain note when a pair cannot be shown. */
  pairNote: string | null;
}

export interface PlaceInspectorNextLook {
  kind: "reconstruction" | "year";
  label: string;
  year?: number;
}

export interface PlaceInspectorModel {
  name: string;
  activeYear: number;
  recordYearsLabel: string | null;
  honesty: PlaceInspectorHonesty;
  note: string;
  evidence: PlaceInspectorEvidence;
  nextLook: PlaceInspectorNextLook | null;
}

function recordYearsLabel(structure: Structure): string | null {
  const years = structure.footprintObservations
    .map((fo) => fo.year)
    .filter((y) => Number.isFinite(y))
    .sort((a, b) => a - b);
  const unique = [...new Set(years)];
  if (unique.length === 0) {
    const tb = structure.temporalBounds;
    if (tb.earliestKnown !== null && tb.latestKnown !== null) {
      return `${tb.earliestKnown}–${tb.latestKnown}`;
    }
    if (tb.displayLabel) return tb.displayLabel;
    return null;
  }
  if (unique.length === 1) return String(unique[0]);
  return `${unique[0]}–${unique[unique.length - 1]}`;
}

function honestyNote(structure: Structure, honesty: PlaceInspectorHonesty): string {
  const derivation = (structure.heightDerivationNote ?? "").trim();
  if (derivation) return derivation;
  if (honesty === "documented") {
    return "Height classed as documented from the structure record.";
  }
  if (honesty === "estimated") {
    return "Height classed as estimated from the structure record.";
  }
  if (honesty === "illustrative") {
    return "Height classed as illustrative from the structure record.";
  }
  return "No recorded height — schematic pad only.";
}

interface SheetCandidate {
  year: number | null;
  label: string;
  imageUrl: string;
}

function collectSheetCandidates(
  dataset: GhostEarthDataset,
  structure: Structure,
): SheetCandidate[] {
  const obsById = new Map(dataset.observations.map((o) => [o.id, o]));
  const sheetById = new Map(dataset.mapSheets.map((s) => [s.id, s]));
  const out: SheetCandidate[] = [];
  const seen = new Set<string>();

  for (const fo of structure.footprintObservations) {
    const obs = obsById.get(fo.observationId);
    const sheetId = obs?.evidenceRef?.sheetId;
    if (!sheetId || seen.has(sheetId)) continue;
    const sheet = sheetById.get(sheetId);
    if (!sheet?.imageUrl) continue;
    seen.add(sheetId);
    out.push({
      year: sheet.year,
      label: sheet.title,
      imageUrl: sheet.imageUrl,
    });
  }

  out.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));
  return out;
}

function collectPhotoCandidates(
  dataset: GhostEarthDataset,
  structure: Structure,
): SheetCandidate[] {
  const placeId = structure.placeId;
  const related = dataset.photographs.filter((photo) => {
    if (photo.reviewStatus === "rejected") return false;
    return photo.relatedEntityIds.some(
      (id) => id === structure.id || id === placeId,
    );
  });
  return related
    .map((photo) => ({
      year: photo.year ?? null,
      label: `${photo.title} (${photo.dateLabel})`,
      imageUrl: photo.thumbnailUrl || photo.imageUrl,
      sortYear: photo.year ?? 9999,
    }))
    .sort((a, b) => a.sortYear - b.sortYear)
    .map(({ year, label, imageUrl }) => ({ year, label, imageUrl }));
}

function buildEvidence(
  dataset: GhostEarthDataset,
  structure: Structure,
): PlaceInspectorEvidence {
  const sheets = collectSheetCandidates(dataset, structure);
  const photos = collectPhotoCandidates(dataset, structure);
  const pool = [...sheets, ...photos].sort(
    (a, b) => (a.year ?? 9999) - (b.year ?? 9999),
  );

  if (pool.length === 0) {
    return {
      before: null,
      after: null,
      pairNote: "No archival still is in the record for this place.",
    };
  }

  if (pool.length === 1) {
    const only = pool[0]!;
    return {
      before: {
        label: only.label,
        imageUrl: only.imageUrl,
        year: only.year,
      },
      after: null,
      pairNote: "Only one image is in the record; the other view is not attached.",
    };
  }

  const before = pool[0]!;
  const after = pool[pool.length - 1]!;
  return {
    before: {
      label: before.label,
      imageUrl: before.imageUrl,
      year: before.year,
    },
    after: {
      label: after.label,
      imageUrl: after.imageUrl,
      year: after.year,
    },
    pairNote: null,
  };
}

function buildNextLook(
  structure: Structure,
  activeYear: number,
  mode: string,
): PlaceInspectorNextLook | null {
  if (mode !== "reconstruction") {
    return {
      kind: "reconstruction",
      label: "Open 3D reconstruction",
    };
  }

  const years = structure.footprintObservations
    .map((fo) => fo.year)
    .filter((y) => Number.isFinite(y))
    .sort((a, b) => a - b);
  const archival = years.find((y) => y !== activeYear);
  if (archival !== undefined) {
    return {
      kind: "year",
      label: `Step to ${archival}`,
      year: archival,
    };
  }

  const earliest = structure.temporalBounds.earliestKnown;
  if (earliest !== null && earliest !== activeYear) {
    return {
      kind: "year",
      label: `Step to ${earliest}`,
      year: earliest,
    };
  }

  return null;
}

export function buildPlaceInspectorModel(input: {
  dataset: GhostEarthDataset;
  structure: Structure;
  activeYear: number;
  mode: string;
}): PlaceInspectorModel {
  const { dataset, structure, activeYear, mode } = input;
  const massing = classifyStructureMassing({
    estimatedHeightMeters: structure.estimatedHeightMeters,
    heightDerivationNote: structure.heightDerivationNote,
    sourceReliability: structure.sourceIds
      .map((id) => dataset.sources.find((s) => s.id === id)?.reliability)
      .find(Boolean),
  });

  return {
    name: structure.name,
    activeYear,
    recordYearsLabel: recordYearsLabel(structure),
    honesty: massing.heightClass,
    note: honestyNote(structure, massing.heightClass),
    evidence: buildEvidence(dataset, structure),
    nextLook: buildNextLook(structure, activeYear, mode),
  };
}
