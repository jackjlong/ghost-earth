import { useMemo, useState } from "react";
import { Crosshair, X } from "lucide-react";
import { resolveObservationForYear } from "@ghost-earth/temporal-engine";
import { useExplorerStore } from "../../state/explorerStore";
import { InstrumentButton } from "../../design-system/primitives";
import { TimeSplitView } from "../comparison/TimeSplitView";
import { ReconstructionBanner } from "../reconstruction/ReconstructionBanner";
import {
  GhostMapPane,
  RECONSTRUCTION_BEARING,
  RECONSTRUCTION_FRAME_ZOOM,
  RECONSTRUCTION_MIN_PITCH,
  RECONSTRUCTION_MIN_ZOOM,
  RECONSTRUCTION_PITCH,
  type HoverTooltipData,
} from "./GhostMapPane";
import { MapLegendHud } from "./MapLegendHud";
import { buildUrbanChangeGeoJSON, getActiveEpochSheets } from "./mapDataBuilders";

export function GhostMapCanvas() {
  const dataset = useExplorerStore((s) => s.dataset);
  const mode = useExplorerStore((s) => s.mode);
  const selectedYear = useExplorerStore((s) => s.selectedYear);
  const comparisonYear = useExplorerStore((s) => s.comparisonYear);
  const splitPosition = useExplorerStore((s) => s.splitPosition);
  const splitOrientation = useExplorerStore((s) => s.splitOrientation);
  const activeSheetIds = useExplorerStore((s) => s.activeSheetIds);
  const sheetsInitialized = useExplorerStore((s) => s.sheetsInitialized);
  const historicalOpacity = useExplorerStore((s) => s.historicalOpacity);
  const showSheetBoundaries = useExplorerStore((s) => s.showSheetBoundaries);
  const showCoverageMask = useExplorerStore((s) => s.showCoverageMask);
  const showGhostFootprints = useExplorerStore((s) => s.showGhostFootprints);
  const showPhotographs = useExplorerStore((s) => s.showPhotographs);
  const showInfrastructure = useExplorerStore((s) => s.showInfrastructure);
  const showResearchGaps = useExplorerStore((s) => s.showResearchGaps);
  const includeOnlineTiles = useExplorerStore((s) => s.includeOnlineTiles);
  const changeThemeFilters = useExplorerStore((s) => s.changeThemeFilters);
  const layerNavOpen = useExplorerStore((s) => s.layerNavOpen);
  const selectedPlaceId = useExplorerStore((s) => s.selectedPlaceId);
  const selectedStructureId = useExplorerStore((s) => s.selectedStructureId);
  const highlightedEntityIds = useExplorerStore((s) => s.highlightedEntityIds);
  const xrayModeActive = useExplorerStore((s) => s.xrayModeActive);
  const xrayPoint = useExplorerStore((s) => s.xrayPoint);
  const xrayRadiusMeters = useExplorerStore((s) => s.xrayRadiusMeters);
  const cameraTarget = useExplorerStore((s) => s.cameraTarget);
  const lastViewport = useExplorerStore((s) => s.lastViewport);
  const cursorCoords = useExplorerStore((s) => s.cursorCoords);

  const selectStructure = useExplorerStore((s) => s.selectStructure);
  const selectPhoto = useExplorerStore((s) => s.selectPhoto);
  const triggerXRay = useExplorerStore((s) => s.triggerXRay);
  const setXRayModeActive = useExplorerStore((s) => s.setXRayModeActive);
  const setMapBounds = useExplorerStore((s) => s.setMapBounds);
  const setLastViewport = useExplorerStore((s) => s.setLastViewport);
  const setCursorCoords = useExplorerStore((s) => s.setCursorCoords);
  const setSplitPosition = useExplorerStore((s) => s.setSplitPosition);
  const setSplitOrientation = useExplorerStore((s) => s.setSplitOrientation);

  const [tooltip, setTooltip] = useState<HoverTooltipData | null>(null);

  const observationResolution = useMemo(
    () => (dataset ? resolveObservationForYear(dataset.epochs, selectedYear) : null),
    [dataset, selectedYear],
  );

  const activeSheetSummary = useMemo(() => {
    if (!dataset) return { count: 0, meanRms: null as number | null };
    const { enabledSheets } = getActiveEpochSheets(
      dataset,
      selectedYear,
      activeSheetIds,
      sheetsInitialized,
    );
    const rmsValues = enabledSheets
      .map((spec) => spec.sheet.georef.rmsErrorMeters)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const meanRms =
      rmsValues.length > 0
        ? rmsValues.reduce((acc, v) => acc + v, 0) / rmsValues.length
        : null;
    return { count: enabledSheets.length, meanRms };
  }, [dataset, selectedYear, activeSheetIds, sheetsInitialized]);

  const changeReport = useMemo(() => {
    if (!dataset || mode !== "change") return null;
    return buildUrbanChangeGeoJSON(dataset, selectedYear, comparisonYear).report;
  }, [dataset, mode, selectedYear, comparisonYear]);

  const observationLabel = observationResolution?.matchedEpoch
    ? `${observationResolution.matchedEpoch.year} · ${observationResolution.matchedEpoch.label}`
    : "Dallas, TX";

  const isReconstruction = mode === "reconstruction";
  const bootCenter = lastViewport?.center;
  const bootZoom = isReconstruction
    ? Math.max(lastViewport?.zoom ?? RECONSTRUCTION_FRAME_ZOOM, RECONSTRUCTION_MIN_ZOOM)
    : lastViewport?.zoom;
  // Deep-link / remount: never boot Reconstruction from a flat lastViewport pitch.
  const bootPitch = isReconstruction
    ? lastViewport && lastViewport.pitch >= RECONSTRUCTION_MIN_PITCH
      ? lastViewport.pitch
      : RECONSTRUCTION_PITCH
    : lastViewport?.pitch;
  const bootBearing = isReconstruction
    ? lastViewport && lastViewport.pitch >= RECONSTRUCTION_MIN_PITCH
      ? lastViewport.bearing
      : RECONSTRUCTION_BEARING
    : lastViewport?.bearing;

  return (
    <main className="ge-map-stage" aria-label="Interactive historical map of Dallas">
      {mode === "split" ? (
        <TimeSplitView
          dataset={dataset}
          selectedYear={selectedYear}
          comparisonYear={comparisonYear}
          splitPosition={splitPosition}
          splitOrientation={splitOrientation}
          onSplitPositionChange={setSplitPosition}
          onSplitOrientationChange={setSplitOrientation}
          activeSheetIds={activeSheetIds}
          sheetsInitialized={sheetsInitialized}
          historicalOpacity={historicalOpacity}
          showSheetBoundaries={showSheetBoundaries}
          showCoverageMask={showCoverageMask}
          showGhostFootprints={showGhostFootprints}
          showPhotographs={showPhotographs}
          showInfrastructure={showInfrastructure}
          showResearchGaps={showResearchGaps}
          includeOnlineTiles={includeOnlineTiles}
          selectedPlaceId={selectedPlaceId}
          selectedStructureId={selectedStructureId}
          highlightedEntityIds={highlightedEntityIds}
          xrayModeActive={xrayModeActive}
          xrayPoint={xrayPoint}
          xrayRadiusMeters={xrayRadiusMeters}
          cameraTarget={cameraTarget}
          initialCenter={bootCenter}
          initialZoom={bootZoom}
          onSelectStructure={(id) => selectStructure(id)}
          onSelectPhoto={(id) => selectPhoto(id)}
          onTriggerXRay={(pt) => triggerXRay(pt)}
          onBoundsChange={setMapBounds}
          onViewportChange={setLastViewport}
          onCursorMove={setCursorCoords}
          onHoverChange={setTooltip}
        />
      ) : (
        <GhostMapPane
          paneId="primary"
          dataset={dataset}
          mode={mode}
          year={selectedYear}
          comparisonYear={comparisonYear}
          activeSheetIds={activeSheetIds}
          sheetsInitialized={sheetsInitialized}
          historicalOpacity={historicalOpacity}
          showSheetBoundaries={showSheetBoundaries}
          showCoverageMask={showCoverageMask}
          showGhostFootprints={showGhostFootprints}
          showPhotographs={showPhotographs}
          showInfrastructure={showInfrastructure}
          showResearchGaps={showResearchGaps}
          includeOnlineTiles={includeOnlineTiles}
          changeThemeFilters={changeThemeFilters}
          selectedPlaceId={selectedPlaceId}
          selectedStructureId={selectedStructureId}
          highlightedEntityIds={highlightedEntityIds}
          xrayModeActive={xrayModeActive}
          xrayPoint={xrayPoint}
          xrayRadiusMeters={xrayRadiusMeters}
          cameraTarget={cameraTarget}
          initialCenter={bootCenter}
          initialZoom={bootZoom}
          initialPitch={bootPitch}
          initialBearing={bootBearing}
          isPrimary={true}
          showControls={true}
          onSelectStructure={(id) => selectStructure(id)}
          onSelectPhoto={(id) => selectPhoto(id)}
          onTriggerXRay={(pt) => triggerXRay(pt)}
          onBoundsChange={setMapBounds}
          onViewportChange={setLastViewport}
          onCursorMove={setCursorCoords}
          onHoverChange={setTooltip}
        />
      )}

      {/* Top-Center Contextual Disclosure Banners */}
      <div
        className={`ge-map-hud-topcenter ${mode === "split" ? "is-below-split" : ""}`.trim()}
        style={{ display: "flex", flexDirection: "column", gap: 8 }}
      >
        {xrayModeActive ? (
          <div
            className="ge-instrument ge-corner-ticks"
            role="status"
            data-testid="xray-active-banner"
            style={{
              padding: "7px 12px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              borderColor: "var(--accent-evidence)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Crosshair size={15} style={{ color: "var(--accent-evidence)", flexShrink: 0 }} />
              <span style={{ fontSize: "0.78rem", color: "var(--parchment)" }}>
                <strong>Spatial X-Ray Active:</strong> Click any coordinate on the map to excavate
                chronological layers ({xrayRadiusMeters}m radius).
              </span>
            </div>
            <InstrumentButton
              variant="ghost"
              onClick={() => setXRayModeActive(false)}
              aria-label="Exit Spatial X-Ray mode"
              style={{ padding: "3px 7px" }}
            >
              <X size={13} />
              <span>Exit</span>
            </InstrumentButton>
          </div>
        ) : null}

        {mode === "reconstruction" ? (
          <ReconstructionBanner
            selectedYear={selectedYear}
            observationLabel={observationLabel}
          />
        ) : null}
      </div>

      {/* Contextual Map Legend & Live WGS84 Coordinate Readout */}
      <MapLegendHud
        mode={mode}
        dataset={dataset}
        selectedYear={selectedYear}
        observationLabel={observationLabel}
        activeSheetCount={activeSheetSummary.count}
        meanRmsMeters={activeSheetSummary.meanRms}
        changeReport={changeReport}
        cursorCoords={cursorCoords}
        layerNavOpen={layerNavOpen}
        showPhotographs={showPhotographs}
        showInfrastructure={showInfrastructure}
        showResearchGaps={showResearchGaps}
      />

      {/* Precision Hover Tooltip */}
      {tooltip ? (
        <div
          className="ge-map-tooltip"
          style={{
            left: Math.min(
              tooltip.x + 14,
              (typeof window !== "undefined" ? window.innerWidth : 1200) - 275,
            ),
            top: Math.min(
              Math.max(tooltip.y - 14, 68),
              (typeof window !== "undefined" ? window.innerHeight : 800) - 185,
            ),
            borderLeft: `3px solid ${tooltip.accentColor}`,
          }}
        >
          <div className="ge-label-kicker" style={{ color: tooltip.accentColor }}>
            {tooltip.kicker}
          </div>
          <div
            className="ge-serif"
            style={{ fontSize: "0.98rem", fontWeight: 600, color: "var(--parchment)", marginTop: 1 }}
          >
            {tooltip.title}
          </div>
          {tooltip.detail ? (
            <div style={{ fontSize: "0.72rem", color: "var(--text-secondary)", marginTop: 2 }}>
              {tooltip.detail}
            </div>
          ) : null}
        </div>
      ) : null}
    </main>
  );
}
