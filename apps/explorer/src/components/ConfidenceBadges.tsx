import type { ReactElement } from "react";
import {
  formatConfidenceDimensionLabel,
  type ConfidenceProfile,
  type InterpretiveCertainty,
  type SourceReliability,
  type SpatialPrecision,
  type TemporalPrecision,
} from "@ghost-earth/domain";

export interface ConfidenceDimensionSpec {
  key: keyof Pick<
    ConfidenceProfile,
    "sourceReliability" | "spatialPrecision" | "temporalPrecision" | "interpretiveCertainty"
  >;
  title: string;
  shortTitle: string;
  value: SourceReliability | SpatialPrecision | TemporalPrecision | InterpretiveCertainty;
  formatted: string;
  tier: "high" | "medium" | "caution" | "conflict";
  explanation: string;
}

const SOURCE_EXPLANATIONS: Record<SourceReliability, { tier: ConfidenceDimensionSpec["tier"]; explanation: string }> = {
  primary_institutional: {
    tier: "high",
    explanation: "Primary archival document held by an institutional repository (Sanborn Fire Insurance map, municipal survey, or archival photograph).",
  },
  contemporary_survey: {
    tier: "high",
    explanation: "Contemporary baseline geospatial survey or OpenStreetMap vector record.",
  },
  secondary_archival: {
    tier: "medium",
    explanation: "Secondary historical compilation, monograph, or cross-referenced directory index.",
  },
};

const SPATIAL_EXPLANATIONS: Record<SpatialPrecision, { tier: ConfidenceDimensionSpec["tier"]; explanation: string }> = {
  footprint_verified: {
    tier: "high",
    explanation: "Building footprint directly digitized from georeferenced archival sheet or contemporary baseline.",
  },
  parcel_verified: {
    tier: "high",
    explanation: "Located to a documented historical parcel, lot, or street corner.",
  },
  block_approximate: {
    tier: "caution",
    explanation: "Constrained to a documented city block without verified exact footprint corners.",
  },
  corridor_approximate: {
    tier: "caution",
    explanation: "Located along a documented street corridor with wider positional uncertainty.",
  },
};

const TEMPORAL_EXPLANATIONS: Record<TemporalPrecision, { tier: ConfidenceDimensionSpec["tier"]; explanation: string }> = {
  exact_date: {
    tier: "high",
    explanation: "Anchored to a specific documented calendar date.",
  },
  year_documented: {
    tier: "high",
    explanation: "Anchored to a directly documented calendar year.",
  },
  interval_bounded: {
    tier: "medium",
    explanation: "Bounded between documented archival observation epochs.",
  },
  approximate: {
    tier: "caution",
    explanation: "Approximate date derived from secondary chronology or stylistic/contextual evidence.",
  },
};

const INTERPRETIVE_EXPLANATIONS: Record<
  InterpretiveCertainty,
  { tier: ConfidenceDimensionSpec["tier"]; explanation: string }
> = {
  corroborated: {
    tier: "high",
    explanation: "Corroborated across two or more independent archival sources.",
  },
  documented_single_source: {
    tier: "medium",
    explanation: "Explicitly documented in a single archival source.",
  },
  inferred: {
    tier: "caution",
    explanation: "Inferred from surrounding archival records; not directly asserted in one source.",
  },
  conflicted: {
    tier: "conflict",
    explanation: "Archival sources contain conflicting statements; consult provenance notes.",
  },
};

export function describeConfidenceProfile(profile: ConfidenceProfile): ConfidenceDimensionSpec[] {
  const sr = SOURCE_EXPLANATIONS[profile.sourceReliability];
  const sp = SPATIAL_EXPLANATIONS[profile.spatialPrecision];
  const tp = TEMPORAL_EXPLANATIONS[profile.temporalPrecision];
  const ic = INTERPRETIVE_EXPLANATIONS[profile.interpretiveCertainty];

  return [
    {
      key: "sourceReliability",
      title: "Source Reliability",
      shortTitle: "Source",
      value: profile.sourceReliability,
      formatted: formatConfidenceDimensionLabel(profile.sourceReliability),
      tier: sr.tier,
      explanation: sr.explanation,
    },
    {
      key: "spatialPrecision",
      title: "Spatial Precision",
      shortTitle: "Spatial",
      value: profile.spatialPrecision,
      formatted: formatConfidenceDimensionLabel(profile.spatialPrecision),
      tier: sp.tier,
      explanation: sp.explanation,
    },
    {
      key: "temporalPrecision",
      title: "Temporal Precision",
      shortTitle: "Temporal",
      value: profile.temporalPrecision,
      formatted: formatConfidenceDimensionLabel(profile.temporalPrecision),
      tier: tp.tier,
      explanation: tp.explanation,
    },
    {
      key: "interpretiveCertainty",
      title: "Interpretive Certainty",
      shortTitle: "Certainty",
      value: profile.interpretiveCertainty,
      formatted: formatConfidenceDimensionLabel(profile.interpretiveCertainty),
      tier: ic.tier,
      explanation: ic.explanation,
    },
  ];
}

export interface ConfidenceBadgesProps {
  confidence: ConfidenceProfile;
  compact?: boolean;
  className?: string;
}

const TIER_SYMBOLS: Record<ConfidenceDimensionSpec["tier"], string> = {
  high: "●",
  medium: "◐",
  caution: "△",
  conflict: "!",
};

export function ConfidenceBadges({
  confidence,
  compact = false,
  className = "",
}: ConfidenceBadgesProps): ReactElement {
  const dims = describeConfidenceProfile(confidence);

  return (
    <div
      className={`ge-conf-strip ${compact ? "ge-conf-strip--compact" : ""} ${className}`.trim()}
      role="list"
      aria-label="Four-dimension confidence assessment"
    >
      {dims.map((dim) => (
        <span
          key={dim.key}
          role="listitem"
          className={`ge-conf-pill ge-conf-pill--${dim.tier}`}
          title={`${dim.title}: ${dim.formatted} — ${dim.explanation}`}
        >
          <span className="ge-conf-pill__sym" aria-hidden="true">
            {TIER_SYMBOLS[dim.tier]}
          </span>
          <span className="ge-conf-pill__dim">{compact ? dim.shortTitle : dim.title}:</span>
          <span className="ge-conf-pill__val">{dim.formatted}</span>
        </span>
      ))}
    </div>
  );
}
