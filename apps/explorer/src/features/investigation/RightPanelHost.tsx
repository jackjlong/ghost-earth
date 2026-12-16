import { useEffect, type JSX } from "react";
import {
  BarChart3,
  BookOpen,
  Crosshair,
  FileSearch,
  GitFork,
  ListTree,
  X,
} from "lucide-react";
import { useExplorerStore, type RightPanelTab } from "../../state/explorerStore";
import { PlaceDossierPanel } from "./PlaceDossierPanel";
import { SpatialXRayPanel } from "./SpatialXRayPanel";
import { AskThePastPanel } from "../search/AskThePastPanel";
import { PlaceBrowserPanel } from "../search/PlaceBrowserPanel";
import { SpatialLineageGraph } from "../morphology/SpatialLineageGraph";
import { UrbanMorphologyPanel } from "../morphology/UrbanMorphologyPanel";
import { EvidenceLensModal } from "../evidence/EvidenceLensModal";
import { PhotoLightbox } from "../photos/PhotoLightbox";
import "./investigation.css";

interface PanelTabMeta {
  id: RightPanelTab;
  label: string;
  shortLabel: string;
  heading: string;
}

const PANEL_TABS: readonly PanelTabMeta[] = [
  { id: "dossier", label: "Dossier", shortLabel: "Dossier", heading: "Archival Place Dossier" },
  { id: "xray", label: "Spatial X-Ray", shortLabel: "X-Ray", heading: "Spatial X-Ray Excavation" },
  { id: "ask", label: "Ask the Past", shortLabel: "Ask", heading: "Ask the Past" },
  { id: "browse", label: "Browse Places", shortLabel: "Browse", heading: "Dallas Place Directory" },
  { id: "lineage", label: "Lineage", shortLabel: "Lineage", heading: "Spatial Lineage Graph" },
  { id: "morphology", label: "Morphology", shortLabel: "Morph", heading: "Temporal Urban Morphology" },
];

function TabIcon({ id }: { id: RightPanelTab }): JSX.Element {
  const size = 12;
  switch (id) {
    case "dossier":
      return <FileSearch size={size} aria-hidden="true" />;
    case "xray":
      return <Crosshair size={size} aria-hidden="true" />;
    case "ask":
      return <BookOpen size={size} aria-hidden="true" />;
    case "browse":
      return <ListTree size={size} aria-hidden="true" />;
    case "lineage":
      return <GitFork size={size} aria-hidden="true" />;
    case "morphology":
      return <BarChart3 size={size} aria-hidden="true" />;
  }
}

export function RightPanelHost(): JSX.Element | null {
  const activeRightPanel = useExplorerStore((s) => s.activeRightPanel);
  const evidenceLensClaimId = useExplorerStore((s) => s.evidenceLensClaimId);
  const selectedPhotoId = useExplorerStore((s) => s.selectedPhotoId);
  const layerNavOpen = useExplorerStore((s) => s.layerNavOpen);
  const openRightPanel = useExplorerStore((s) => s.openRightPanel);
  const closeRightPanel = useExplorerStore((s) => s.closeRightPanel);
  const openEvidenceLens = useExplorerStore((s) => s.openEvidenceLens);
  const selectPhoto = useExplorerStore((s) => s.selectPhoto);
  const setLayerNavOpen = useExplorerStore((s) => s.setLayerNavOpen);

  // Global Escape handler: dismisses topmost overlay first (Evidence Lens -> Photo Lightbox -> Right Drawer -> Mobile Layer Nav)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (evidenceLensClaimId !== null) {
        e.preventDefault();
        openEvidenceLens(null);
      } else if (selectedPhotoId !== null) {
        e.preventDefault();
        selectPhoto(null);
      } else if (activeRightPanel !== null) {
        e.preventDefault();
        closeRightPanel();
      } else if (layerNavOpen && typeof window !== "undefined" && window.innerWidth <= 768) {
        e.preventDefault();
        setLayerNavOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    evidenceLensClaimId,
    selectedPhotoId,
    activeRightPanel,
    layerNavOpen,
    openEvidenceLens,
    selectPhoto,
    closeRightPanel,
    setLayerNavOpen,
  ]);

  const hasAnyActiveSurface =
    activeRightPanel !== null || evidenceLensClaimId !== null || selectedPhotoId !== null;

  if (!hasAnyActiveSurface) return null;

  const activeMeta = PANEL_TABS.find((t) => t.id === activeRightPanel) ?? null;

  return (
    <>
      {activeRightPanel !== null && (
        <>
          {/* Mobile slide-over dismissal scrim */}
          <div
            className="ge-drawer-mobile-scrim"
            aria-hidden="true"
            onClick={closeRightPanel}
          />

          <aside
            className="ge-right-drawer ge-instrument ge-corner-ticks"
            role="complementary"
            aria-label={activeMeta?.heading ?? "Historical Investigation Drawer"}
            data-testid="right-investigation-drawer"
          >
            {/* Compact Archival Tab Rail + Close */}
            <header className="ge-drawer-header">
              <nav className="ge-drawer-tabs" aria-label="Investigation panels">
                {PANEL_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`ge-drawer-tab ${activeRightPanel === tab.id ? "is-active" : ""}`}
                    onClick={() => openRightPanel(tab.id)}
                    aria-current={activeRightPanel === tab.id ? "page" : undefined}
                    title={tab.label}
                  >
                    <TabIcon id={tab.id} />
                    <span>{tab.shortLabel}</span>
                  </button>
                ))}
              </nav>

              <button
                type="button"
                className="ge-btn ge-btn--icon ge-drawer-close"
                onClick={closeRightPanel}
                aria-label="Close investigative drawer"
                title="Close panel (Esc)"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </header>

            {/* Active Investigative View */}
            <div className="ge-drawer-body">
              {activeRightPanel === "dossier" && <PlaceDossierPanel />}
              {activeRightPanel === "xray" && <SpatialXRayPanel />}
              {activeRightPanel === "ask" && <AskThePastPanel />}
              {activeRightPanel === "browse" && <PlaceBrowserPanel />}
              {activeRightPanel === "lineage" && <SpatialLineageGraph />}
              {activeRightPanel === "morphology" && <UrbanMorphologyPanel />}
            </div>
          </aside>
        </>
      )}

      {/* Evidence Lens Modal */}
      {evidenceLensClaimId !== null && <EvidenceLensModal />}

      {/* Archival Photograph Lightbox */}
      {selectedPhotoId !== null && <PhotoLightbox />}
    </>
  );
}
