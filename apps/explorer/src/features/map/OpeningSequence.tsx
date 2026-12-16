import { useEffect, useState } from "react";
import { ArrowRight, Compass } from "lucide-react";
import { InstrumentButton } from "../../design-system/primitives";
import { useExplorerStore } from "../../state/explorerStore";

/**
 * First-session flow (research/ux/v2-experience-references.md):
 * Today’s Dallas → ease to 1905 Sanborn at Commerce & Akard → invite one story
 * (Oriental Hotel). Skippable; bypassed on deep links / reduced motion.
 */
export function OpeningSequence() {
  const introActive = useExplorerStore((s) => s.introActive);
  const dismissIntro = useExplorerStore((s) => s.dismissIntro);
  const setSelectedYear = useExplorerStore((s) => s.setSelectedYear);
  const setMode = useExplorerStore((s) => s.setMode);
  const setHighlightedEntityIds = useExplorerStore((s) => s.setHighlightedEntityIds);
  const setLayerNavOpen = useExplorerStore((s) => s.setLayerNavOpen);
  const selectStructure = useExplorerStore((s) => s.selectStructure);
  const flyTo = useExplorerStore((s) => s.flyTo);

  const [phase, setPhase] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    if (!introActive) return;

    setLayerNavOpen(false);
    setSelectedYear(2026);
    setMode("archive");
    // Phase 0: today’s downtown — sharp enough for USGS ortho (~z15), Main–Elm–Commerce.
    flyTo({ lon: -96.7995, lat: 32.7805, zoom: 15.0, pitch: 0, bearing: 0 });

    const t1 = window.setTimeout(() => {
      setPhase(1);
      setSelectedYear(1905);
      flyTo({ lon: -96.7988, lat: 32.7802, zoom: 16.2 });
    }, 1600);

    const t2 = window.setTimeout(() => {
      setPhase(2);
      const currentDataset = useExplorerStore.getState().dataset;
      if (currentDataset) {
        const oriental =
          currentDataset.structures.find(
            (s) =>
              s.status === "vanished" &&
              s.name.toLowerCase().includes("oriental"),
          ) ??
          currentDataset.structures.find(
            (s) =>
              s.status === "vanished" && s.name.toLowerCase().includes("city hall"),
          ) ??
          currentDataset.structures.find((s) => s.status === "vanished");

        if (oriental) {
          setHighlightedEntityIds([oriental.id]);
          flyTo({ lon: oriental.centroid[0], lat: oriental.centroid[1], zoom: 16.6 });
        }
      }
    }, 3200);

    const t3 = window.setTimeout(() => {
      dismissIntro();
    }, 5200);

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
  }, [
    introActive,
    dismissIntro,
    flyTo,
    setHighlightedEntityIds,
    setLayerNavOpen,
    setMode,
    setSelectedYear,
  ]);

  if (!introActive) return null;

  const handleSee1905 = () => {
    setSelectedYear(1905);
    setMode("archive");
    setLayerNavOpen(false);
    flyTo({ lon: -96.7988, lat: 32.7802, zoom: 16.2 });
    dismissIntro();
  };

  const handleOpenStory = () => {
    const currentDataset = useExplorerStore.getState().dataset;
    const oriental = currentDataset?.structures.find(
      (s) => s.status === "vanished" && s.name.toLowerCase().includes("oriental"),
    );
    setSelectedYear(1905);
    setMode("archive");
    setLayerNavOpen(false);
    if (oriental) {
      selectStructure(oriental.id, { openDossier: true, fly: true });
    }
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
            Ghost Earth · Dallas
          </span>
        </div>

        <h1
          className="ge-serif"
          style={{ fontSize: "1.75rem", lineHeight: 1.12, color: "var(--parchment)", marginBottom: 8 }}
        >
          The city beneath the city
        </h1>

        <p style={{ fontSize: "0.84rem", color: "var(--text-secondary)", lineHeight: 1.55 }}>
          {phase === 0
            ? "Downtown Dallas, along Main, Elm, and Commerce — today."
            : phase === 1
              ? "1905: five fire-insurance sheets of this corner. Beyond their edges, that year was not mapped — not demolished."
              : "One story: the Oriental Hotel (1893–1924). Open it, or keep exploring the years that actually have coverage."}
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
            {phase === 0 ? "TODAY" : phase === 1 ? "1905" : "ONE STORY"}
          </span>

          <div style={{ display: "flex", gap: 8 }}>
            {phase < 2 ? (
              <InstrumentButton
                variant="primary"
                onClick={handleSee1905}
                data-testid="skip-intro-button"
              >
                <span>See 1905</span>
                <ArrowRight size={13} aria-hidden="true" />
              </InstrumentButton>
            ) : (
              <>
                <InstrumentButton onClick={handleSee1905} data-testid="skip-intro-button">
                  <span>Keep exploring</span>
                </InstrumentButton>
                <InstrumentButton
                  variant="primary"
                  onClick={handleOpenStory}
                  data-testid="intro-open-story"
                >
                  <span>Open the story</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </InstrumentButton>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
