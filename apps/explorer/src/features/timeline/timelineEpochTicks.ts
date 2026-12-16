import type { EpochDefinition } from "@ghost-earth/domain";

export interface TimelineEpochTick {
  id: string;
  year: number;
  label: string;
  isBaseline: boolean;
  /** 0–100 position along the year track (min epoch → max epoch). */
  percent: number;
}

/**
 * Build on-track tick marks for verified observation epochs only.
 * Never invents years between epochs — only years present on the records.
 */
export function buildTimelineEpochTicks(
  epochs: readonly EpochDefinition[],
): TimelineEpochTick[] {
  const valid = epochs
    .filter((ep) => Number.isFinite(ep.year))
    .slice()
    .sort((a, b) => a.year - b.year);

  if (valid.length === 0) return [];

  const minYear = valid[0]!.year;
  const maxYear = valid[valid.length - 1]!.year;
  const span = Math.max(1, maxYear - minYear);

  return valid.map((ep) => ({
    id: ep.id,
    year: ep.year,
    label: ep.label,
    isBaseline: ep.isBaseline === true,
    percent: Math.min(100, Math.max(0, ((ep.year - minYear) / span) * 100)),
  }));
}
