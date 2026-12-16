import { describe, expect, it } from "vitest";
import type { EpochDefinition } from "@ghost-earth/domain";
import { buildTimelineEpochTicks } from "../../apps/explorer/src/features/timeline/timelineEpochTicks";

function epoch(partial: Partial<EpochDefinition> & Pick<EpochDefinition, "id" | "year">): EpochDefinition {
  return {
    label: `${partial.year}`,
    dateLabel: String(partial.year),
    epochType: "historical_map",
    primarySourceIds: [],
    mapSheetIds: [],
    coveragePolygonIds: [],
    summary: "fixture",
    ...partial,
  };
}

describe("buildTimelineEpochTicks", () => {
  it("returns no ticks when the dataset has no epochs", () => {
    expect(buildTimelineEpochTicks([])).toEqual([]);
  });

  it("marks only epoch years that already exist — never invents in-between years", () => {
    const ticks = buildTimelineEpochTicks([
      epoch({ id: "epoch-1905", year: 1905, label: "1905 Sanborn" }),
      epoch({ id: "epoch-1930", year: 1930, label: "1930 Fairchild" }),
      epoch({ id: "epoch-2026", year: 2026, label: "Present", isBaseline: true }),
    ]);

    expect(ticks.map((t) => t.year)).toEqual([1905, 1930, 2026]);
    expect(ticks.map((t) => t.year)).not.toContain(1910);
    expect(ticks.map((t) => t.year)).not.toContain(1950);
  });

  it("sorts ticks by year ascending and positions them along the track", () => {
    const ticks = buildTimelineEpochTicks([
      epoch({ id: "epoch-2026", year: 2026, isBaseline: true }),
      epoch({ id: "epoch-1892", year: 1892, label: "1892 Sanborn" }),
      epoch({ id: "epoch-1930", year: 1930 }),
    ]);

    expect(ticks.map((t) => t.year)).toEqual([1892, 1930, 2026]);
    expect(ticks[0]?.percent).toBe(0);
    expect(ticks[ticks.length - 1]?.percent).toBe(100);
    expect(ticks[1]?.percent).toBeCloseTo(((1930 - 1892) / (2026 - 1892)) * 100, 5);
  });

  it("preserves id, label, and baseline flag from the epoch record", () => {
    const ticks = buildTimelineEpochTicks([
      epoch({
        id: "epoch-1945",
        year: 1945,
        label: "1945 USDA Aerial",
        isBaseline: false,
      }),
      epoch({
        id: "epoch-2026",
        year: 2026,
        label: "2026 Contemporary Survey",
        isBaseline: true,
      }),
    ]);

    expect(ticks[0]).toMatchObject({
      id: "epoch-1945",
      year: 1945,
      label: "1945 USDA Aerial",
      isBaseline: false,
    });
    expect(ticks[1]).toMatchObject({
      id: "epoch-2026",
      year: 2026,
      label: "2026 Contemporary Survey",
      isBaseline: true,
    });
  });

  it("drops epochs with non-finite years", () => {
    const ticks = buildTimelineEpochTicks([
      epoch({ id: "epoch-bad", year: Number.NaN }),
      epoch({ id: "epoch-1905", year: 1905 }),
    ]);
    expect(ticks.map((t) => t.year)).toEqual([1905]);
    expect(ticks[0]?.percent).toBe(0);
  });
});
