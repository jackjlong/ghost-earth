import { useMemo } from "react";
import { ChevronLeft, ExternalLink, Layers, SlidersHorizontal } from "lucide-react";
import { HairlineDivider, InstrumentButton, ToggleRow } from "../../design-system/primitives";
import { useExplorerStore } from "../../state/explorerStore";
import { getActiveEpochSheets } from "./mapDataBuilders";

export function LayerNavigator() {
  const dataset = useExplorerStore((s) => s.dataset);
  const selectedYear = useExplorerStore((s) => s.selectedYear);
  const layerNavOpen = useExplorerStore((s) => s.layerNavOpen);
  const setLayerNavOpen = useExplorerStore((s) => s.setLayerNavOpen);

  const historicalOpacity = useExplorerStore((s) => s.historicalOpacity);
  const setHistoricalOpacity = useExplorerStore((s) => s.setHistoricalOpacity);
  const activeSheetIds = useExplorerStore((s) => s.activeSheetIds);
  const sheetsInitialized = useExplorerStore((s) => s.sheetsInitialized);
  const toggleSheetId = useExplorerStore((s) => s.toggleSheetId);

  const showGhostFootprints = useExplorerStore((s) => s.showGhostFootprints);
  const setShowGhostFootprints = useExplorerStore((s) => s.setShowGhostFootprints);
  const showSheetBoundaries = useExplorerStore((s) => s.showSheetBoundaries);
  const setShowSheetBoundaries = useExplorerStore((s) => s.setShowSheetBoundaries);
  const showCoverageMask = useExplorerStore((s) => s.showCoverageMask);
  const setShowCoverageMask = useExplorerStore((s) => s.setShowCoverageMask);
  const showPhotographs = useExplorerStore((s) => s.showPhotographs);
  const setShowPhotographs = useExplorerStore((s) => s.setShowPhotographs);
  const showInfrastructure = useExplorerStore((s) => s.showInfrastructure);
  const setShowInfrastructure = useExplorerStore((s) => s.setShowInfrastructure);
  const showResearchGaps = useExplorerStore((s) => s.showResearchGaps);
  const setShowResearchGaps = useExplorerStore((s) => s.setShowResearchGaps);
  const includeOnlineTiles = useExplorerStore((s) => s.includeOnlineTiles);
  const setIncludeOnlineTiles = useExplorerStore((s) => s.setIncludeOnlineTiles);

  const sourceById = useMemo(
    () => new Map(dataset?.sources.map((src) => [src.id, src]) ?? []),
    [dataset],
  );

  const activeBundle = useMemo(() => {
    if (!dataset) return null;
    return getActiveEpochSheets(dataset, selectedYear, activeSheetIds, sheetsInitialized);
  }, [dataset, selectedYear, activeSheetIds, sheetsInitialized]);

  const epochSheets = activeBundle?.epochSheets ?? [];
  const matchedEpoch = activeBundle?.resolution.matchedEpoch ?? null;

  return (
    <>
      {!layerNavOpen ? (
        <div className="ge-layer-nav-reopen">
          <InstrumentButton
            onClick={() => setLayerNavOpen(true)}
            aria-label="Open Historical Layer Navigator"
            data-testid="reopen-layer-nav"
          >
            <Layers size={14} aria-hidden="true" />
            <span>Layers</span>
          </InstrumentButton>
        </div>
      ) : null}

      <aside
        className={`ge-instrument ge-corner-ticks ge-layer-nav ${layerNavOpen ? "" : "is-collapsed"}`}
        aria-label="Historical Layer Navigator"
        aria-hidden={!layerNavOpen}
        data-testid="layer-navigator"
      >
        <div className="ge-panel-header">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <SlidersHorizontal size={14} style={{ color: "var(--accent-evidence)" }} aria-hidden="true" />
            <span className="ge-label-kicker" style={{ color: "var(--parchment)" }}>
              Historical Layers
            </span>
          </div>
          <InstrumentButton
            variant="ghost"
            onClick={() => setLayerNavOpen(false)}
            aria-label="Collapse layer navigator"
            style={{ padding: 4 }}
          >
            <ChevronLeft size={15} />
          </InstrumentButton>
        </div>

        <div className="ge-panel-body">
          {/* Historical Raster Opacity */}
          <div className="ge-section-block">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <label htmlFor="ge-opacity-slider" className="ge-label-kicker">
                Archival Map Opacity
              </label>
              <span
                className="ge-mono"
                style={{ fontSize: "0.74rem", color: "var(--parchment)" }}
                data-testid="opacity-value"
              >
                {Math.round(historicalOpacity * 100)}%
              </span>
            </div>
            <input
              id="ge-opacity-slider"
              aria-label="Archival map opacity"
              data-testid="historical-opacity-slider"
              className="ge-range"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={historicalOpacity}
              onChange={(e) => setHistoricalOpacity(Number(e.target.value))}
            />
          </div>

          {/* Active Georeferenced Map Sheets */}
          <div className="ge-section-block">
            <HairlineDivider
              label={
                matchedEpoch
                  ? `${matchedEpoch.year} Sheets (${epochSheets.length})`
                  : "Active Map Sheets"
              }
            />

            {epochSheets.length === 0 ? (
              <p style={{ fontSize: "0.74rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
                {matchedEpoch?.isBaseline
                  ? "Viewing contemporary Dallas baseline (no historical raster sheet active)."
                  : "No georeferenced archival map sheets loaded for this epoch."}
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {epochSheets.map((sheet) => {
                  const checked = !sheetsInitialized || activeSheetIds.includes(sheet.id);
                  const src = sourceById.get(sheet.sourceId);
                  return (
                    <div
                      key={sheet.id}
                      style={{
                        padding: "7px 8px",
                        border: "1px solid var(--border-hairline)",
                        background: checked ? "rgba(200, 164, 110, 0.06)" : "transparent",
                      }}
                    >
                      <label
                        style={{
                          display: "flex",
                          alignItems: "flex-start",
                          gap: 8,
                          cursor: "pointer",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSheetId(sheet.id)}
                          style={{ accentColor: "#c8a46e", marginTop: 2, cursor: "pointer" }}
                        />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontSize: "0.76rem",
                              fontWeight: 500,
                              color: "var(--text-primary)",
                              lineHeight: 1.3,
                            }}
                          >
                            {sheet.title}
                          </div>
                          <div
                            className="ge-mono"
                            style={{
                              fontSize: "0.66rem",
                              color: "var(--text-secondary)",
                              marginTop: 3,
                              display: "flex",
                              flexWrap: "wrap",
                              gap: "4px 8px",
                            }}
                          >
                            {sheet.georef.rmsErrorMeters !== null ? (
                              <span style={{ color: "var(--accent-evidence)" }}>
                                RMS {sheet.georef.rmsErrorMeters.toFixed(1)}m
                              </span>
                            ) : (
                              <span>±{sheet.georef.estimatedUncertaintyMeters}m est.</span>
                            )}
                            {sheet.scaleLabel ? <span>{sheet.scaleLabel}</span> : null}
                            <span>{sheet.georef.method.toUpperCase()}</span>
                          </div>
                          {src?.url ? (
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noreferrer"
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                fontSize: "0.66rem",
                                marginTop: 3,
                              }}
                            >
                              <span>{src.institution}</span>
                              <ExternalLink size={10} />
                            </a>
                          ) : null}
                        </div>
                      </label>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Vector & Documentary Overlays */}
          <div className="ge-section-block">
            <HairlineDivider label="Cartographic Overlays" />

            <ToggleRow
              id="toggle-ghost-footprints"
              label="Ghost & Historic Footprints"
              description="Vanished, surviving, and altered building polygons"
              checked={showGhostFootprints}
              onChange={setShowGhostFootprints}
              swatchClassName="ge-swatch--vanished"
            />
            <ToggleRow
              id="toggle-sheet-boundaries"
              label="Sheet Boundaries"
              description="Dashed framing around georeferenced archival plates"
              checked={showSheetBoundaries}
              onChange={setShowSheetBoundaries}
            />
            <ToggleRow
              id="toggle-coverage-mask"
              label="Observation Coverage Mask"
              description="Mapped archival footprint boundary for current epoch"
              checked={showCoverageMask}
              onChange={setShowCoverageMask}
            />
            <ToggleRow
              id="toggle-photographs"
              label="Archival Photographs"
              description="Located camera pins & directional view cones"
              checked={showPhotographs}
              onChange={setShowPhotographs}
            />
            <ToggleRow
              id="toggle-infrastructure"
              label="Vanished Infrastructure"
              description="Old Trinity channel, vanished rail corridors & viaducts"
              checked={showInfrastructure}
              onChange={setShowInfrastructure}
            />
            <ToggleRow
              id="toggle-research-gaps"
              label="Research & Coverage Gaps"
              description="Shade areas lacking digitized plates in this epoch"
              checked={showResearchGaps}
              onChange={setShowResearchGaps}
              swatchClassName="ge-swatch--unobserved"
            />
            <ToggleRow
              id="toggle-online-tiles"
              label="Modern Earth Basemap"
              description="OpenFreeMap streets + USGS National Map orthoimagery (no API key). Softer past zoom 16. Turn off for offline drafting."
              checked={includeOnlineTiles}
              onChange={setIncludeOnlineTiles}
            />
          </div>
        </div>
      </aside>
    </>
  );
}
