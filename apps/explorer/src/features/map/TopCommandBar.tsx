import {
  BarChart3,
  BookOpen,
  Box,
  Columns2,
  Compass,
  Crosshair,
  Ghost,
  GitBranch,
  GitCompareArrows,
  Layers,
  Map as MapIcon,
  MessageSquareQuote,
  Search,
} from "lucide-react";
import { InstrumentButton } from "../../design-system/primitives";
import { useExplorerStore, type ExplorerMode, type RightPanelTab } from "../../state/explorerStore";

interface ModeSpec {
  id: ExplorerMode;
  label: string;
  shortLabel: string;
  icon: typeof MapIcon;
}

const MODES: ModeSpec[] = [
  { id: "archive", label: "Archive", shortLabel: "Archive", icon: MapIcon },
  { id: "split", label: "Time Split", shortLabel: "Split", icon: Columns2 },
  { id: "ghost", label: "Ghost Structures", shortLabel: "Ghosts", icon: Ghost },
  { id: "reconstruction", label: "Reconstruction", shortLabel: "3D", icon: Box },
  { id: "change", label: "Urban Change", shortLabel: "Change", icon: GitCompareArrows },
];

export function TopCommandBar() {
  const mode = useExplorerStore((s) => s.mode);
  const setMode = useExplorerStore((s) => s.setMode);
  const activeRightPanel = useExplorerStore((s) => s.activeRightPanel);
  const openRightPanel = useExplorerStore((s) => s.openRightPanel);
  const closeRightPanel = useExplorerStore((s) => s.closeRightPanel);
  const xrayModeActive = useExplorerStore((s) => s.xrayModeActive);
  const toggleXRayMode = useExplorerStore((s) => s.toggleXRayMode);
  const layerNavOpen = useExplorerStore((s) => s.layerNavOpen);
  const toggleLayerNav = useExplorerStore((s) => s.toggleLayerNav);

  const togglePanel = (panel: RightPanelTab) => {
    if (activeRightPanel === panel) {
      closeRightPanel();
    } else {
      openRightPanel(panel);
    }
  };

  return (
    <header className="ge-topbar" role="banner">
      {/* Left: Brand mark + Layer drawer button */}
      <div className="ge-brand">
        <InstrumentButton
          variant="icon"
          active={layerNavOpen}
          onClick={toggleLayerNav}
          aria-expanded={layerNavOpen}
          aria-label="Toggle historical layer navigator"
          title="Toggle historical layer navigator"
          data-testid="toggle-layer-nav"
        >
          <Layers size={15} />
        </InstrumentButton>

        <div className="ge-brand-mark" aria-hidden="true">
          <Compass size={16} />
        </div>

        <div style={{ minWidth: 0 }}>
          <div className="ge-brand-title">GHOST EARTH</div>
          <div className="ge-brand-subtitle">Dallas — The City Beneath the City</div>
        </div>
      </div>

      {/* Center: 5 Spatial Viewing Mode Tabs */}
      <nav
        className="ge-mode-tabs"
        role="tablist"
        aria-label="Spatial viewing modes"
        data-testid="mode-switcher"
      >
        {MODES.map((m) => {
          const Icon = m.icon;
          const isSelected = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              data-testid={`mode-tab-${m.id}`}
              className={`ge-mode-tab ${isSelected ? "is-active" : ""} ${m.id === "reconstruction" ? "ge-mode-tab--recon" : ""}`.trim()}
              title={
                m.id === "reconstruction"
                  ? "Reconstruction — pitched schematic 3D massing from documented footprints and story counts"
                  : m.label
              }
              onClick={() => setMode(m.id)}
            >
              <Icon size={13} aria-hidden="true" />
              <span className="ge-mode-tab-label-full">{m.label}</span>
              <span className="ge-mode-tab-label-short">{m.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Right: Investigative Instrument Triggers */}
      <div className="ge-topbar-actions" role="toolbar" aria-label="Investigation instruments">
        <InstrumentButton
          active={xrayModeActive}
          onClick={toggleXRayMode}
          aria-pressed={xrayModeActive}
          data-testid="action-xray"
          title="Spatial X-Ray — excavate chronological layers at any coordinate"
        >
          <Crosshair size={14} aria-hidden="true" />
          <span className="ge-btn-label-hide-sm">X-Ray</span>
        </InstrumentButton>

        <InstrumentButton
          active={activeRightPanel === "ask"}
          onClick={() => togglePanel("ask")}
          data-testid="action-ask"
          title="Ask the Past — source-grounded archival research assistant"
        >
          <MessageSquareQuote size={14} aria-hidden="true" />
          <span className="ge-btn-label-hide-sm">Ask the Past</span>
        </InstrumentButton>

        <InstrumentButton
          active={activeRightPanel === "browse"}
          onClick={() => togglePanel("browse")}
          data-testid="action-browse"
          title="Browse Places & Historical Address Resolver"
        >
          <Search size={14} aria-hidden="true" />
          <span className="ge-btn-label-hide-sm">Browse Places</span>
        </InstrumentButton>

        <InstrumentButton
          active={activeRightPanel === "morphology"}
          onClick={() => togglePanel("morphology")}
          data-testid="action-morphology"
          title="Temporal Urban Morphology metrics & disclosures"
        >
          <BarChart3 size={14} aria-hidden="true" />
          <span className="ge-btn-label-hide-sm">Morphology</span>
        </InstrumentButton>

        <InstrumentButton
          active={activeRightPanel === "lineage"}
          onClick={() => togglePanel("lineage")}
          data-testid="action-lineage"
          title="Spatial Lineage Graph — replacement and occupancy relations"
        >
          <GitBranch size={14} aria-hidden="true" />
          <span className="ge-btn-label-hide-sm">Lineage</span>
        </InstrumentButton>

        <InstrumentButton
          variant="icon"
          active={activeRightPanel === "dossier"}
          onClick={() => togglePanel("dossier")}
          data-testid="action-dossier"
          aria-label="Open Place Dossier"
          title="Place Investigation Dossier"
        >
          <BookOpen size={14} aria-hidden="true" />
        </InstrumentButton>
      </div>
    </header>
  );
}
