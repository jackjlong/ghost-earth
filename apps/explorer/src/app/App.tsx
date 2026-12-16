import { useEffect } from "react";
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import { InstrumentButton } from "../design-system/primitives";
import { PlaceInspector } from "../features/investigation/PlaceInspector";
import { RightPanelHost } from "../features/investigation/RightPanelHost";
import { GhostMapCanvas } from "../features/map/GhostMapCanvas";
import { LayerNavigator } from "../features/map/LayerNavigator";
import { OpeningSequence } from "../features/map/OpeningSequence";
import { ThemeChipsBar } from "../features/map/ThemeChipsBar";
import { TopCommandBar } from "../features/map/TopCommandBar";
import { TimelineDock } from "../features/timeline/TimelineDock";
import { useExplorerStore } from "../state/explorerStore";

export function App() {
  const dataset = useExplorerStore((s) => s.dataset);
  const loading = useExplorerStore((s) => s.loading);
  const error = useExplorerStore((s) => s.error);
  const activeRightPanel = useExplorerStore((s) => s.activeRightPanel);
  const loadDataset = useExplorerStore((s) => s.loadDataset);
  const syncFromUrl = useExplorerStore((s) => s.syncFromUrl);

  useEffect(() => {
    syncFromUrl();
    void loadDataset();

    const onPopState = () => {
      syncFromUrl();
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [loadDataset, syncFromUrl]);

  return (
    <div
      className={`ge-shell has-place-inspector ${activeRightPanel !== null ? "has-right-drawer" : ""}`.trim()}
      data-testid="ghost-earth-app"
    >
      {/* Full-Bleed MapLibre GL JS Spatial Canvas (Single or Time Split) */}
      <GhostMapCanvas />

      {/* Top Museum Cartographic Command Bar */}
      <TopCommandBar />

      {/* Area 4 — theme chips for change types present in the current year pair */}
      <ThemeChipsBar />

      {/* Collapsible Left Historical Layer Navigator */}
      <LayerNavigator />

      {/* Bottom Temporal Navigation Engine */}
      <TimelineDock />

      {/* Always-on console place inspector (area 1) */}
      <PlaceInspector />

      {/* Right-Side Investigative Drawer, Evidence Lens Modal & Photo Lightbox */}
      <RightPanelHost />

      {/* Restrained Opening Sequence (Immediately Skippable / Bypassed on Deep Link) */}
      <OpeningSequence />

      {/* Dataset Loading / Error Banner (Non-blocking over basemap) */}
      {loading && !dataset ? (
        <div
          className="ge-instrument ge-corner-ticks"
          role="status"
          aria-live="polite"
          style={{
            position: "fixed",
            top: "calc(var(--top-bar-height) + 16px)",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: "var(--z-drawer)",
            padding: "8px 14px",
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: "0.78rem",
            color: "var(--parchment)",
          }}
        >
          <Loader2 size={14} style={{ color: "var(--accent-evidence)" }} aria-hidden="true" />
          <span className="ge-mono">Loading Dallas archival dataset…</span>
        </div>
      ) : null}

      {error ? (
        <div
          className="ge-instrument ge-corner-ticks"
          role="alert"
          style={{
            position: "fixed",
            top: "calc(var(--top-bar-height) + 16px)",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: "var(--z-drawer)",
            padding: "10px 14px",
            display: "flex",
            alignItems: "center",
            gap: 10,
            borderColor: "var(--status-vanished)",
          }}
        >
          <AlertTriangle size={15} style={{ color: "var(--status-vanished)", flexShrink: 0 }} />
          <div style={{ fontSize: "0.78rem" }}>
            <strong style={{ color: "var(--parchment)" }}>Archival Dataset Unavailable:</strong>{" "}
            <span style={{ color: "var(--text-secondary)" }}>{error}</span>
          </div>
          <InstrumentButton onClick={() => void loadDataset()}>
            <RefreshCw size={12} />
            <span>Retry</span>
          </InstrumentButton>
        </div>
      ) : null}
    </div>
  );
}

export default App;
