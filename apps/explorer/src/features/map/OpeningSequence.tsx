import { useEffect, useState } from "react";
import { ArrowRight, Compass } from "lucide-react";
import { InstrumentButton } from "../../design-system/primitives";
import { useExplorerStore } from "../../state/explorerStore";

/**
 * Restrained 3.5s choreographed opening transition:
 * Contemporary Dallas -> settles over Main/Commerce/Akard -> sweeps to 1905 Sanborn ->
 * highlights a verified vanished structure (Old Dallas City Hall / Oriental Hotel) -> hands control to user.
 * Immediately skippable and bypassed on URL deep links or prefers-reduced-motion.
 */
export function OpeningSequence() {
  const introActive = useExplorerStore((s) => s.introActive);
  const dismissIntro = useExplorerStore((s) => s.dismissIntro);
  const setSelectedYear = useExplorerStore((s) => s.setSelectedYear);
  const setMode = useExplorerStore((s) => s.setMode);
  const setHighlightedEntityIds = useExplorerStore((s) => s.setHighlightedEntityIds);
  const flyTo = useExplorerStore((s) => s.flyTo);

  const [phase, setPhase] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    if (!introActive) return;

    // Phase 0 (0ms): Present-day city framing over modern imagery
    setSelectedYear(2026);
    setMode("archive");
    flyTo({ lon: -96.805, lat: 32.8, zoom: 12.2, pitch: 0, bearing: 0 });

    // Phase 1 (1100ms): Sweep timeline to 1905 Sanborn survey over Commerce & Akard
    const t1 = window.setTimeout(() => {
      setPhase(1);
      setSelectedYear(1905);
      flyTo({ lon: -96.7988, lat: 32.7802, zoom: 16.25 });
    }, 1100);

    // Phase 2 (2300ms): Highlight a verified vanished landmark (Old City Hall / Oriental Hotel)
    const t2 = window.setTimeout(() => {
      setPhase(2);
      const currentDataset = useExplorerStore.getState().dataset;
      if (currentDataset) {
        const featured =
          currentDataset.structures.find(
            (s) =>
              s.status === "vanished" &&
              (s.name.toLowerCase().includes("city hall") ||
                s.name.toLowerCase().includes("oriental")),
          ) ?? currentDataset.structures.find((s) => s.status === "vanished");

        if (featured) {
          setHighlightedEntityIds([featured.id]);
          flyTo({ lon: featured.centroid[0], lat: featured.centroid[1], zoom: 16.55 });
        }
      }
    }, 2300);

    // Complete automatically at 3600ms
    const t3 = window.setTimeout(() => {
      dismissIntro();
    }, 3600);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setSelectedYear(1905);
        setMode("archive");
        dismissIntro();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [introActive, dismissIntro, flyTo, setHighlightedEntityIds, setMode, setSelectedYear]);

  if (!introActive) return null;

  const handleSkip = () => {
    setSelectedYear(1905);
    setMode("archive");
    dismissIntro();
  };

  return (
    <div
      className="ge-intro-overlay"
      role="dialog"
      aria-modal="false"
      aria-label="Ghost Earth introduction"
      data-testid="opening-sequence"
    >
      <div />
      <div className="ge-intro-card ge-corner-ticks">
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <Compass size={15} style={{ color: "var(--accent-evidence)" }} aria-hidden="true" />
          <span className="ge-label-kicker" style={{ color: "var(--accent-evidence)" }}>
            Ghost Earth · Archival Spatial Instrument
          </span>
        </div>

        <h1
          className="ge-serif"
          style={{ fontSize: "1.75rem", lineHeight: 1.12, color: "var(--parchment)", marginBottom: 8 }}
        >
          Dallas — The City Beneath the City
        </h1>

        <p style={{ fontSize: "0.84rem", color: "var(--text-secondary)", lineHeight: 1.55 }}>
          {phase === 0
            ? "Positioning over contemporary Downtown Dallas along Main, Elm, and Commerce Streets…"
            : phase === 1
              ? "Draping georeferenced 1905 Sanborn Fire Insurance Survey plates over the historic core…"
              : "Surfacing verified vanished landmarks — open Reconstruction for pitched schematic 3D massing from documented story counts."}
        </p>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            marginTop: 16,
            paddingTop: 12,
            borderTop: "1px solid var(--border-hairline)",
          }}
        >
          <span className="ge-mono" style={{ fontSize: "0.7rem", color: "var(--text-secondary)" }}>
            {phase === 0
              ? "2026 BASELINE"
              : phase === 1
                ? "1905 SANBORN SURVEY"
                : "ARCHIVE · 3D READY"}
          </span>

          <InstrumentButton
            variant="primary"
            onClick={handleSkip}
            data-testid="skip-intro-button"
          >
            <span>Skip intro</span>
            <ArrowRight size={13} aria-hidden="true" />
          </InstrumentButton>
        </div>
      </div>
    </div>
  );
}
