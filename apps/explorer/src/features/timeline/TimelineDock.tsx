import { useCallback, useEffect, useMemo } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from "lucide-react";
import {
  getNextObservationYear,
  resolveObservationForYear,
} from "@ghost-earth/temporal-engine";
import { InstrumentButton } from "../../design-system/primitives";
import { useExplorerStore } from "../../state/explorerStore";
import { buildTimelineEpochTicks } from "./timelineEpochTicks";

export function TimelineDock() {
  const dataset = useExplorerStore((s) => s.dataset);
  const mode = useExplorerStore((s) => s.mode);
  const selectedYear = useExplorerStore((s) => s.selectedYear);
  const comparisonYear = useExplorerStore((s) => s.comparisonYear);
  const isPlaying = useExplorerStore((s) => s.isPlaying);
  const selectedStructureId = useExplorerStore((s) => s.selectedStructureId);
  const selectedPhotoId = useExplorerStore((s) => s.selectedPhotoId);
  const evidenceLensClaimId = useExplorerStore((s) => s.evidenceLensClaimId);

  const setSelectedYear = useExplorerStore((s) => s.setSelectedYear);
  const setComparisonYear = useExplorerStore((s) => s.setComparisonYear);
  const togglePlayback = useExplorerStore((s) => s.togglePlayback);
  const setIsPlaying = useExplorerStore((s) => s.setIsPlaying);

  const sortedEpochs = useMemo(() => {
    if (!dataset) return [];
    return [...dataset.epochs].sort((a, b) => a.year - b.year);
  }, [dataset]);

  // Area 3 — tick marks only for epochs already in the dataset (no invented years).
  const epochTicks = useMemo(
    () => buildTimelineEpochTicks(sortedEpochs),
    [sortedEpochs],
  );

  const minYear = epochTicks[0]?.year ?? sortedEpochs[0]?.year ?? 1892;
  const maxYear =
    epochTicks[epochTicks.length - 1]?.year ??
    sortedEpochs[sortedEpochs.length - 1]?.year ??
    2026;
  const span = Math.max(1, maxYear - minYear);

  const resolution = useMemo(
    () => resolveObservationForYear(sortedEpochs, selectedYear),
    [sortedEpochs, selectedYear],
  );

  const prevObsYear = useMemo(
    () => getNextObservationYear(sortedEpochs, selectedYear, "previous"),
    [sortedEpochs, selectedYear],
  );
  const nextObsYear = useMemo(
    () => getNextObservationYear(sortedEpochs, selectedYear, "next"),
    [sortedEpochs, selectedYear],
  );

  const selectedStructure = useMemo(() => {
    if (!dataset || !selectedStructureId) return null;
    return dataset.structures.find((s) => s.id === selectedStructureId) ?? null;
  }, [dataset, selectedStructureId]);

  // Playback strictly steps across genuine verified observation epochs
  useEffect(() => {
    if (!isPlaying || sortedEpochs.length < 2) return;
    const timer = window.setInterval(() => {
      const current = useExplorerStore.getState().selectedYear;
      const next = getNextObservationYear(sortedEpochs, current, "next");
      if (next !== null) {
        setSelectedYear(next);
      } else {
        // Reached latest epoch: pause cleanly so users inspect the present baseline
        setIsPlaying(false);
      }
    }, 2200);
    return () => window.clearInterval(timer);
  }, [isPlaying, sortedEpochs, setSelectedYear, setIsPlaying]);

  // Global ArrowLeft / ArrowRight observation stepping (when not typing in inputs, dragging sliders, or inspecting modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (selectedPhotoId !== null || evidenceLensClaimId !== null) return;
      const active = document.activeElement;
      if (
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement ||
        active?.getAttribute("role") === "slider"
      ) {
        return;
      }
      if (sortedEpochs.length === 0) return;
      const current = useExplorerStore.getState().selectedYear;
      const target = getNextObservationYear(
        sortedEpochs,
        current,
        e.key === "ArrowRight" ? "next" : "previous",
      );
      if (target !== null) {
        e.preventDefault();
        setSelectedYear(target);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sortedEpochs, setSelectedYear, selectedPhotoId, evidenceLensClaimId]);

  const toPercent = useCallback(
    (year: number): number => Math.min(100, Math.max(0, ((year - minYear) / span) * 100)),
    [minYear, span],
  );

  // Selected structure lifespan bar on the timeline track
  const lifespanBar = useMemo(() => {
    if (!selectedStructure) return null;
    const tb = selectedStructure.temporalBounds;
    const start = tb.earliestKnown ?? tb.earliestPossibleConstruction;
    const end =
      selectedStructure.status === "surviving" || selectedStructure.status === "altered"
        ? maxYear
        : (tb.latestPossibleDemolition ?? tb.latestKnown ?? start);
    if (start === null || end === null) return null;
    const left = toPercent(Math.max(minYear, start));
    const right = toPercent(Math.min(maxYear, Math.max(start, end)));
    return {
      leftPct: left,
      widthPct: Math.max(1.2, right - left),
      label: `${selectedStructure.name} (${tb.displayLabel ?? `${start}–${end}`})`,
      color:
        selectedStructure.status === "vanished"
          ? "var(--status-vanished)"
          : selectedStructure.status === "surviving"
            ? "var(--status-surviving)"
            : "var(--status-altered)",
    };
  }, [selectedStructure, minYear, maxYear, toPercent]);

  // Documented historical events ticks
  const eventTicks = useMemo(() => {
    if (!dataset) return [];
    return dataset.events.filter(
      (evt) => evt.reviewStatus !== "rejected" && evt.year >= minYear && evt.year <= maxYear,
    );
  }, [dataset, minYear, maxYear]);

  // Archival observation span bar (earliest historical sheet -> latest historical sheet)
  const historicalEpochs = useMemo(
    () => sortedEpochs.filter((ep) => !ep.isBaseline),
    [sortedEpochs],
  );
  const archivalSpanStartPct =
    historicalEpochs.length > 0 ? toPercent(historicalEpochs[0]!.year) : 0;
  const archivalSpanEndPct =
    historicalEpochs.length > 0
      ? toPercent(historicalEpochs[historicalEpochs.length - 1]!.year)
      : 0;

  return (
    <footer
      className="ge-timeline-dock"
      role="region"
      aria-label="Temporal navigation engine"
      data-testid="timeline-dock"
    >
      {/* Top control & disclosure row */}
      <div className="ge-timeline-toprow">
        {/* Left: Playback & Epoch Step controls + Selected Year */}
        <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <div className="ge-timeline-controls">
            <InstrumentButton
              variant="icon"
              disabled={prevObsYear === null}
              onClick={() => {
                if (prevObsYear !== null) setSelectedYear(prevObsYear);
              }}
              aria-label="Step to previous observation epoch"
              title={
                prevObsYear !== null
                  ? `Step back to ${prevObsYear} observation`
                  : "At earliest observation epoch"
              }
              data-testid="timeline-step-back"
            >
              <SkipBack size={14} />
            </InstrumentButton>

            <InstrumentButton
              variant="icon"
              active={isPlaying}
              onClick={togglePlayback}
              aria-label={isPlaying ? "Pause epoch playback" : "Play observation epochs"}
              title={isPlaying ? "Pause observation playback" : "Step through verified epochs"}
              data-testid="timeline-play-toggle"
            >
              {isPlaying ? <Pause size={14} /> : <Play size={14} />}
            </InstrumentButton>

            <InstrumentButton
              variant="icon"
              disabled={nextObsYear === null}
              onClick={() => {
                if (nextObsYear !== null) setSelectedYear(nextObsYear);
              }}
              aria-label="Step to next observation epoch"
              title={
                nextObsYear !== null
                  ? `Step forward to ${nextObsYear} observation`
                  : "At latest observation epoch"
              }
              data-testid="timeline-step-forward"
            >
              <SkipForward size={14} />
            </InstrumentButton>
          </div>

          <div className="ge-year-readout">
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span className="ge-label-kicker" style={{ fontSize: "0.6rem" }}>
                Selected Year
              </span>
              <span className="ge-year-big" data-testid="selected-year-display">
                {selectedYear}
              </span>
            </div>

            {/* CRITICAL: Honest Selected Year vs Available Observation Year Disclosure */}
            <div
              className={`ge-disclosure-pill ${resolution.isExactMatch ? "ge-disclosure-pill--exact" : ""}`}
              role="status"
              aria-live="polite"
              data-testid="observation-disclosure-banner"
            >
              {resolution.isExactMatch ? (
                <CheckCircle2 size={13} style={{ color: "var(--status-surviving)", flexShrink: 0 }} />
              ) : (
                <AlertCircle size={13} style={{ color: "var(--accent-evidence)", flexShrink: 0 }} />
              )}
              <span>{resolution.disclosureText}</span>
            </div>
          </div>
        </div>

        {/* Right: Quick Epoch Selector / Comparison Year selector in Split & Change modes */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {lifespanBar ? (
            <span
              className="ge-mono"
              style={{
                fontSize: "0.68rem",
                color: "var(--text-secondary)",
                borderLeft: `3px solid ${lifespanBar.color}`,
                paddingLeft: 7,
              }}
              data-testid="timeline-lifespan-label"
            >
              {lifespanBar.label}
            </span>
          ) : null}

          {mode === "split" || mode === "change" ? (
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: "0.72rem",
                color: "var(--text-secondary)",
              }}
            >
              <span className="ge-label-kicker">Compare With:</span>
              <select
                aria-label="Comparison observation epoch"
                data-testid="comparison-year-select"
                value={comparisonYear}
                onChange={(e) => setComparisonYear(Number(e.target.value))}
                style={{
                  background: "var(--bg-surface)",
                  color: "var(--parchment)",
                  border: "1px solid var(--border-brass)",
                  padding: "3px 8px",
                  fontFamily: "var(--font-mono)",
                  fontSize: "0.72rem",
                }}
              >
                {sortedEpochs.map((ep) => (
                  <option key={ep.id} value={ep.year}>
                    {ep.year} — {ep.label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div
              className="ge-mono ge-timeline-epoch-chips"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: "0.66rem",
                color: "var(--text-secondary)",
              }}
            >
              <span>Epochs:</span>
              {sortedEpochs.map((ep) => {
                const isMatched = resolution.matchedEpoch?.id === ep.id;
                return (
                  <button
                    key={ep.id}
                    type="button"
                    data-testid={`epoch-chip-${ep.year}`}
                    onClick={() => setSelectedYear(ep.year)}
                    style={{
                      appearance: "none",
                      border: `1px solid ${isMatched ? "var(--accent-evidence)" : "var(--border-hairline)"}`,
                      background: isMatched ? "var(--accent-evidence-soft)" : "transparent",
                      color: isMatched ? "var(--parchment)" : "var(--text-secondary)",
                      padding: "2px 6px",
                      fontFamily: "var(--font-mono)",
                      fontSize: "0.67rem",
                    }}
                  >
                    {ep.isBaseline ? `${ep.year} Present` : ep.year}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Interactive Scrubber Track with Coverage Bar, Lifespan Bar, Event Ticks & Epoch Markers */}
      <div className="ge-timeline-track-wrap">
        <div className="ge-timeline-rail">
          {/* Archival Map Coverage Span Bar */}
          {archivalSpanEndPct > archivalSpanStartPct ? (
            <div
              className="ge-timeline-coverage-bar"
              style={{
                left: `${archivalSpanStartPct}%`,
                width: `${archivalSpanEndPct - archivalSpanStartPct}%`,
              }}
              title="Archival georeferenced map observation span"
            />
          ) : null}

          {/* Selected Building Lifespan Bar */}
          {lifespanBar ? (
            <div
              className="ge-timeline-lifespan-bar"
              style={{
                left: `${lifespanBar.leftPct}%`,
                width: `${lifespanBar.widthPct}%`,
                backgroundColor: lifespanBar.color,
              }}
              title={lifespanBar.label}
            />
          ) : null}

          {/* Documented Historical Event Ticks */}
          {eventTicks.map((evt) => (
            <div
              key={evt.id}
              className="ge-event-tick"
              style={{ left: `${toPercent(evt.year)}%` }}
              title={`${evt.dateLabel}: ${evt.title}`}
            />
          ))}

          {/* Verified Observation Epoch Markers — years present in the dataset only */}
          {epochTicks.map((tick) => {
            const isMatched = resolution.matchedEpoch?.id === tick.id;
            return (
              <button
                key={tick.id}
                type="button"
                className={`ge-epoch-tick ${isMatched ? "is-active" : ""}${tick.isBaseline ? " ge-epoch-tick--baseline" : ""}`}
                style={{ left: `${tick.percent}%` }}
                onClick={() => setSelectedYear(tick.year)}
                title={`${tick.year} — ${tick.label}`}
                aria-label={`Jump to ${tick.year} ${tick.label}`}
                data-testid={`timeline-epoch-tick-${tick.year}`}
                data-epoch-id={tick.id}
              >
                <span className="ge-epoch-tick-label">
                  {tick.isBaseline ? `${tick.year} Present` : tick.year}
                </span>
              </button>
            );
          })}
        </div>

        {/* Continuous accessible range slider overlaid cleanly on track */}
        <input
          type="range"
          aria-label="Timeline year scrubber"
          data-testid="timeline-scrubber"
          min={minYear}
          max={maxYear}
          step={1}
          value={Math.min(maxYear, Math.max(minYear, selectedYear))}
          onChange={(e) => setSelectedYear(Number(e.target.value))}
          className="ge-range"
          style={{
            position: "absolute",
            left: 18,
            right: 18,
            width: "calc(100% - 36px)",
            top: 8,
            height: 8,
            background: "transparent",
            margin: 0,
            zIndex: 2,
          }}
        />
      </div>
    </footer>
  );
}
