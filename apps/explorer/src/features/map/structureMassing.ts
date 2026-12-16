/**
 * Classify 3D massing honesty for a structure.
 *
 * Height class answers "how do we know the vertical size?"
 * Geometry class answers "how do we know the footprint?"
 */

export type HeightClass = "documented" | "estimated" | "illustrative" | "unknown";
export type GeometryClass = "documented" | "estimated" | "illustrative";

export interface StructureMassingInput {
  estimatedHeightMeters: number | null;
  heightDerivationNote: string;
  sourceReliability?: string | null;
}

export interface StructureMassingClassification {
  hasKnownHeight: boolean;
  extrusionHeight: number;
  heightClass: HeightClass;
  geometryClass: GeometryClass;
}

/**
 * Schematic one-story pad for footprints without a recorded height.
 * Tall enough to read as volume when pitched; not a fabricated multi-story claim.
 */
export const UNKNOWN_HEIGHT_PAD_METERS = 5.5;

export function classifyStructureMassing(
  input: StructureMassingInput,
): StructureMassingClassification {
  const note = (input.heightDerivationNote ?? "").toLowerCase();
  const hasKnownHeight =
    input.estimatedHeightMeters !== null &&
    Number.isFinite(input.estimatedHeightMeters) &&
    input.estimatedHeightMeters > 0;

  const isIllustrative =
    note.includes("illustrative") ||
    (input.sourceReliability === "contemporary_survey" &&
      !note.includes("documented") &&
      !/\bmeasured\b/.test(note));

  const isDocumentedHeight =
    hasKnownHeight &&
    !isIllustrative &&
    (note.includes("documented architectural height") ||
      note.includes("documented height") ||
      note.includes("documented 19-story") ||
      note.includes("documented 17-story") ||
      (note.startsWith("documented") && note.includes("height")));

  let heightClass: HeightClass;
  if (!hasKnownHeight) {
    heightClass = "unknown";
  } else if (isIllustrative) {
    heightClass = "illustrative";
  } else if (isDocumentedHeight) {
    heightClass = "documented";
  } else {
    heightClass = "estimated";
  }

  // Footprints stay documented unless the note marks the massing/plan as illustrative
  // (including contemporary OSM fabric treated as illustrative city context).
  const geometryClass: GeometryClass =
    note.includes("illustrative") ||
    (isIllustrative && input.sourceReliability === "contemporary_survey")
      ? "illustrative"
      : "documented";

  return {
    hasKnownHeight,
    extrusionHeight: hasKnownHeight
      ? input.estimatedHeightMeters!
      : UNKNOWN_HEIGHT_PAD_METERS,
    heightClass,
    geometryClass,
  };
}
