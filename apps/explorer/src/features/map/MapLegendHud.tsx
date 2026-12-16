import type { GhostEarthDataset, LonLat } from "@ghost-earth/domain";
import type { UrbanChangeReport } from "@ghost-earth/spatial-engine";
import { Crosshair, Info } from "lucide-react";
import type { ExplorerMode } from "../../state/explorerStore";

interface MapLegendHudProps {
  mode: ExplorerMode;
  dataset: GhostEarthDataset | null;
  selectedYear: number;
  observationLabel: string;
  activeSheetCount: number;
  meanRmsMeters: number | null;
  changeReport: UrbanChangeReport | null;
  cursorCoords: LonLat | null;
  layerNavOpen: boolean;
  showPhotographs: boolean;
  showInfrastructure: boolean;
  showResearchGaps: boolean;
}

function formatCoord(coords: LonLat | null): string {
  if (!coords) return "32.7805° N, 96.7995° W";
  const [lon, lat] = coords;
  const latStr = `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? "N" : "S"}`;
  const lonStr = `${Math.abs(lon).toFixed(4)}° ${lon >= 0 ? "E" : "W"}`;
  return `${latStr}, ${lonStr}`;
}

export function MapLegendHud({
  mode,
  dataset,
  observationLabel,
  activeSheetCount,
  meanRmsMeters,
  changeReport,
  cursorCoords,
  layerNavOpen,
  showPhotographs,
  showInfrastructure,
  showResearchGaps,
}: MapLegendHudProps) {
  return (
    <aside
      className={`ge-map-hud-bottomleft ${layerNavOpen ? "has-left-nav" : ""}`}
      aria-label="Map legend and spatial metadata"
    >
      {/* Contextual Mode Legend */}
      <div className="ge-legend-box ge-corner-ticks" data-testid="map-contextual-legend">
        {mode === "change" && changeReport ? (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span className="ge-label-kicker" style={{ color: "var(--parchment)" }}>
                Urban Change · {changeReport.fromObservationYear ?? changeReport.fromYear} →{" "}
                {changeReport.toObservationYear ?? changeReport.toYear}
              </span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 10px" }}>
              <div className="ge-legend-row">
                <span className="ge-swatch ge-swatch--vanished" aria-hidden="true" />
                <span>Demolished ({changeReport.summary.demolished})</span>
              </div>
              <div className="ge-legend-row">
                <span className="ge-swatch ge-swatch--surviving" aria-hidden="true" />
                <span>Constructed ({changeReport.summary.constructed})</span>
              </div>
              <div className="ge-legend-row">
                <span className="ge-swatch ge-swatch--altered" aria-hidden="true" />
                <span>
                  Altered (
                  {changeReport.summary.expanded +
                    changeReport.summary.reduced +
                    changeReport.summary.use_changed}
                  )
                </span>
              </div>
              <div className="ge-legend-row">
                <span
                  className="ge-swatch"
                  style={{ background: "rgba(140,149,139,0.35)", borderColor: "#9ca49a" }}
                  aria-hidden="true"
                />
                <span>Persisting ({changeReport.summary.persisting})</span>
              </div>
              <div className="ge-legend-row" style={{ gridColumn: "1 / -1" }}>
                <span className="ge-swatch ge-swatch--unobserved" aria-hidden="true" />
                <span>Unobserved outside coverage ({changeReport.summary.unobservedCount})</span>
              </div>
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 6,
                paddingTop: 5,
                borderTop: "1px solid var(--border-hairline)",
                color: "var(--text-secondary)",
                fontSize: "0.68rem",
                lineHeight: 1.35,
              }}
            >
              <Info size={12} style={{ color: "var(--accent-evidence)", flexShrink: 0, marginTop: 2 }} />
              <span>
                Unobserved areas outside the dashed coverage mask are strictly excluded from
                demolition and construction counts.
              </span>
            </div>
          </>
        ) : (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span className="ge-label-kicker" style={{ color: "var(--parchment)" }}>
                {mode === "archive"
                  ? "Explore"
                  : mode === "split"
                    ? "Compare periods"
                    : mode === "reconstruction"
                      ? "3D · documented / estimated / illustrative"
                      : mode === "ghost"
                        ? "Discover"
                        : "Map legend"}
              </span>
              {mode !== "reconstruction" && activeSheetCount > 0 ? (
                <span
                  className="ge-mono"
                  style={{ fontSize: "0.66rem", color: "var(--accent-evidence)" }}
                  data-testid="sheet-rmse-badge"
                >
                  {activeSheetCount} sheet{activeSheetCount === 1 ? "" : "s"}
                  {meanRmsMeters !== null ? ` · RMS ${meanRmsMeters.toFixed(1)}m` : ""}
                </span>
              ) : mode === "reconstruction" ? (
                <span
                  className="ge-mono"
                  style={{ fontSize: "0.66rem", color: "var(--accent-evidence)" }}
                  data-testid="reconstruction-legend-badge"
                >
                  Extruded · pitched view
                </span>
              ) : null}
            </div>

            {mode === "reconstruction" ? (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 10px" }}>
                <div className="ge-legend-row">
                  <span
                    className="ge-swatch"
                    style={{ background: "rgba(193, 108, 82, 0.72)", borderColor: "var(--status-vanished)" }}
                    aria-hidden="true"
                  />
                  <span>Vanished massing</span>
                </div>
                <div className="ge-legend-row">
                  <span
                    className="ge-swatch"
                    style={{ background: "rgba(125, 156, 145, 0.72)", borderColor: "var(--status-surviving)" }}
                    aria-hidden="true"
                  />
                  <span>Surviving massing</span>
                </div>
                <div className="ge-legend-row">
                  <span
                    className="ge-swatch"
                    style={{ background: "rgba(200, 164, 110, 0.72)", borderColor: "var(--status-altered)" }}
                    aria-hidden="true"
                  />
                  <span>Altered massing</span>
                </div>
                <div className="ge-legend-row">
                  <span
                    className="ge-swatch"
                    style={{ background: "rgba(60, 71, 65, 0.85)", borderColor: "#3c4741" }}
                    aria-hidden="true"
                  />
                  <span>Documented footprint / unknown height</span>
                </div>
                <div className="ge-legend-row">
                  <span
                    className="ge-swatch"
                    style={{ background: "rgba(138, 122, 92, 0.85)", borderColor: "#8a7a5c" }}
                    aria-hidden="true"
                  />
                  <span>Illustrative height</span>
                </div>
                {showInfrastructure ? (
                  <div className="ge-legend-row" style={{ gridColumn: "1 / -1" }}>
                    <span
                      style={{
                        width: 14,
                        height: 0,
                        borderTop: "2px dashed #6e8b99",
                        flexShrink: 0,
                      }}
                      aria-hidden="true"
                    />
                    <span>River / Rail (context)</span>
                  </div>
                ) : null}
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 10px" }}>
                <div className="ge-legend-row">
                  <span className="ge-swatch ge-swatch--vanished" aria-hidden="true" />
                  <span>Vanished (hatched)</span>
                </div>
                <div className="ge-legend-row">
                  <span className="ge-swatch ge-swatch--surviving" aria-hidden="true" />
                  <span>Surviving</span>
                </div>
                <div className="ge-legend-row">
                  <span className="ge-swatch ge-swatch--altered" aria-hidden="true" />
                  <span>Altered</span>
                </div>
                <div className="ge-legend-row">
                  <span className="ge-swatch ge-swatch--unresolved" aria-hidden="true" />
                  <span>Unresolved (dashed)</span>
                </div>
                {showPhotographs ? (
                  <div className="ge-legend-row">
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: "50%",
                        background: "#111512",
                        border: "2px solid var(--accent-evidence)",
                        marginLeft: 2,
                        marginRight: 2,
                        flexShrink: 0,
                      }}
                      aria-hidden="true"
                    />
                    <span>Archival Photo</span>
                  </div>
                ) : null}
                {showInfrastructure ? (
                  <div className="ge-legend-row">
                    <span
                      style={{
                        width: 14,
                        height: 0,
                        borderTop: "2px dashed #6e8b99",
                        flexShrink: 0,
                      }}
                      aria-hidden="true"
                    />
                    <span>River / Rail</span>
                  </div>
                ) : null}
                {showResearchGaps ? (
                  <div className="ge-legend-row" style={{ gridColumn: "1 / -1" }}>
                    <span className="ge-swatch ge-swatch--unobserved" aria-hidden="true" />
                    <span>Outside Active Epoch Coverage</span>
                  </div>
                ) : null}
              </div>
            )}
          </>
        )}
      </div>

      {/* Live WGS84 Coordinate & Attribution Strip */}
      <div className="ge-coord-bar" data-testid="coordinate-readout">
        <Crosshair size={12} style={{ color: "var(--accent-evidence)" }} aria-hidden="true" />
        <span>WGS84 {formatCoord(cursorCoords)}</span>
        <span style={{ color: "var(--border-strong)" }}>|</span>
        <span>{observationLabel || dataset?.city.name || "Dallas, TX"}</span>
      </div>
    </aside>
  );
}
