import {
  BarChart3,
  BookOpen,
  Box,
  Columns2,
  Compass,
  Crosshair,
  GitBranch,
  GitCompareArrows,
  Layers,
  Map as MapIcon,
  MessageSquareQuote,
  MoreHorizontal,
  Search,
  Sparkles,
} from "lucide-react";
import { useState } from "react";
import { InstrumentButton } from "../../design-system/primitives";
import { useExplorerStore, type ExplorerMode, type RightPanelTab } from "../../state/explorerStore";

interface ModeSpec {
  id: ExplorerMode;
  label: string;
  shortLabel: string;
  icon: typeof MapIcon;
  title: string;
}

/** Primary experience verbs — Explore / Compare / Discover / 3D / Change. */
const MODES: ModeSpec[] = [
  {
    id: "archive",
    label: "Explore",
    shortLabel: "Explore",
    icon: MapIcon,
    title: "Explore — travel the historical landscape for the selected year",
  },
  {
    id: "split",
    label: "Compare",
    shortLabel: "Compare",
    icon: Columns2,
    title: "Compare — swipe two periods at the same place",
  },
  {
    id: "ghost",
    label: "Discover",
    shortLabel: "Discover",
    icon: Sparkles,
    title: "Discover — vanished footprints, photographs, and stories",
  },
  {
    id: "reconstruction",
    label: "3D",
    shortLabel: "3D",
    icon: Box,
    title: "3D — pitched massing with documented vs estimated geometry labeled",
  },
  {
    id: "change",
    label: "Change",
    shortLabel: "Change",
    icon: GitCompareArrows,
    title: "Change — coverage-aware urban transformation between periods",
  },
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
  const [researchOpen, setResearchOpen] = useState(false);

  const togglePanel = (panel: RightPanelTab) => {
    setResearchOpen(false);
    if (activeRightPanel === panel) {
      closeRightPanel();
    } else {
      openRightPanel(panel);
    }
  };

  return (
    <header className="ge-topbar" role="banner">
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

      <nav
        className="ge-mode-tabs"
        role="tablist"
        aria-label="Exploration modes"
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
              title={m.title}
              onClick={() => setMode(m.id)}
            >
              <Icon size={13} aria-hidden="true" />
              <span className="ge-mode-tab-label-full">{m.label}</span>
              <span className="ge-mode-tab-label-short">{m.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      <div className="ge-topbar-actions" role="toolbar" aria-label="Discovery and research">
        <InstrumentButton
          active={activeRightPanel === "browse"}
          onClick={() => togglePanel("browse")}
          data-testid="action-browse"
          title="Find a place or historical address"
        >
          <Search size={14} aria-hidden="true" />
          <span className="ge-btn-label-hide-sm">Find</span>
        </InstrumentButton>

        <InstrumentButton
          active={activeRightPanel === "dossier"}
          onClick={() => togglePanel("dossier")}
          data-testid="action-dossier"
          aria-label="Open place story"
          title="Place story and evidence"
        >
          <BookOpen size={14} aria-hidden="true" />
          <span className="ge-btn-label-hide-sm">Story</span>
        </InstrumentButton>

        <div className="ge-research-menu">
          <InstrumentButton
            variant="icon"
            active={researchOpen || ["ask", "xray", "morphology", "lineage"].includes(activeRightPanel ?? "")}
            onClick={() => setResearchOpen((o) => !o)}
            aria-expanded={researchOpen}
            aria-haspopup="menu"
            data-testid="action-research-menu"
            title="Research tools"
          >
            <MoreHorizontal size={14} />
          </InstrumentButton>
          {researchOpen ? (
            <div className="ge-research-popover" role="menu">
              <button type="button" role="menuitem" data-testid="action-xray" onClick={() => { toggleXRayMode(); setResearchOpen(false); }}>
                <Crosshair size={13} /> Spatial X-Ray
              </button>
              <button type="button" role="menuitem" data-testid="action-ask" onClick={() => togglePanel("ask")}>
                <MessageSquareQuote size={13} /> Ask the Past
              </button>
              <button type="button" role="menuitem" data-testid="action-morphology" onClick={() => togglePanel("morphology")}>
                <BarChart3 size={13} /> Morphology
              </button>
              <button type="button" role="menuitem" data-testid="action-lineage" onClick={() => togglePanel("lineage")}>
                <GitBranch size={13} /> Lineage
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
