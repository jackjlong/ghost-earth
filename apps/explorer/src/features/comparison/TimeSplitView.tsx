import { useCallback, useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import type maplibregl from "maplibre-gl";
import { Columns2, GripHorizontal, GripVertical, Rows2 } from "lucide-react";
import type { GhostEarthDataset, LonLat } from "@ghost-earth/domain";
import { resolveObservationForYear } from "@ghost-earth/temporal-engine";
import { InstrumentButton } from "../../design-system/primitives";
import type { CameraTarget, SplitOrientation } from "../../state/explorerStore";
import { GhostMapPane, type HoverTooltipData } from "../map/GhostMapPane";

interface TimeSplitViewProps {
  dataset: GhostEarthDataset | null;
  selectedYear: number;
  comparisonYear: number;
  splitPosition: number;
  splitOrientation: SplitOrientation;
  onSplitPositionChange: (pos: number) => void;
  onSplitOrientationChange: (orientation: SplitOrientation) => void;
  activeSheetIds: readonly string[];
  sheetsInitialized: boolean;
  historicalOpacity: number;
  showSheetBoundaries: boolean;
  showCoverageMask: boolean;
  showGhostFootprints: boolean;
  showPhotographs: boolean;
  showInfrastructure: boolean;
  showResearchGaps: boolean;
  includeOnlineTiles: boolean;
  selectedPlaceId: string | null;
  selectedStructureId: string | null;
  highlightedEntityIds: readonly string[];
  xrayModeActive: boolean;
  xrayPoint: LonLat | null;
  xrayRadiusMeters: number;
  cameraTarget: CameraTarget | null;
  initialCenter?: LonLat;
  initialZoom?: number;
  onSelectStructure: (structureId: string) => void;
  onSelectPhoto: (photoId: string) => void;
  onTriggerXRay: (point: LonLat) => void;
  onBoundsChange: (bounds: [number, number, number, number]) => void;
  onViewportChange?: (vp: { center: LonLat; zoom: number; bearing: number; pitch: number }) => void;
  onCursorMove: (coords: LonLat | null) => void;
  onHoverChange: (tooltip: HoverTooltipData | null) => void;
}

export function TimeSplitView({
  dataset,
  selectedYear,
  comparisonYear,
  splitPosition,
  splitOrientation,
  onSplitPositionChange,
  onSplitOrientationChange,
  activeSheetIds,
  sheetsInitialized,
  historicalOpacity,
  showSheetBoundaries,
  showCoverageMask,
  showGhostFootprints,
  showPhotographs,
  showInfrastructure,
  showResearchGaps,
  includeOnlineTiles,
  selectedPlaceId,
  selectedStructureId,
  highlightedEntityIds,
  xrayModeActive,
  xrayPoint,
  xrayRadiusMeters,
  cameraTarget,
  initialCenter,
  initialZoom,
  onSelectStructure,
  onSelectPhoto,
  onTriggerXRay,
  onBoundsChange,
  onViewportChange,
  onCursorMove,
  onHoverChange,
}: TimeSplitViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const leftMapRef = useRef<maplibregl.Map | null>(null);
  const rightMapRef = useRef<maplibregl.Map | null>(null);
  const isSyncingRef = useRef(false);
  const draggingRef = useRef(false);

  // Attach strict bidirectional camera lock without feedback loops
  const bindCameraSync = useCallback(() => {
    const left = leftMapRef.current;
    const right = rightMapRef.current;
    if (!left || !right) return;

    const syncCamera = (source: maplibregl.Map, target: maplibregl.Map) => {
      if (isSyncingRef.current) return;
      isSyncingRef.current = true;
      try {
        target.jumpTo({
          center: source.getCenter(),
          zoom: source.getZoom(),
          bearing: source.getBearing(),
          pitch: source.getPitch(),
        });
      } finally {
        isSyncingRef.current = false;
      }
    };

    const onLeftMove = () => syncCamera(left, right);
    const onRightMove = () => syncCamera(right, left);

    left.on("move", onLeftMove);
    right.on("move", onRightMove);

    // Align right map immediately to left map's initial camera
    syncCamera(left, right);

    return () => {
      left.off("move", onLeftMove);
      right.off("move", onRightMove);
    };
  }, []);

  const cleanupSyncRef = useRef<(() => void) | undefined>(undefined);

  const handleLeftReady = useCallback(
    (map: maplibregl.Map) => {
      leftMapRef.current = map;
      cleanupSyncRef.current?.();
      cleanupSyncRef.current = bindCameraSync();
    },
    [bindCameraSync],
  );

  const handleRightReady = useCallback(
    (map: maplibregl.Map) => {
      rightMapRef.current = map;
      cleanupSyncRef.current?.();
      cleanupSyncRef.current = bindCameraSync();
    },
    [bindCameraSync],
  );

  useEffect(() => {
    return () => {
      cleanupSyncRef.current?.();
    };
  }, []);

  const updateFromClientCoords = useCallback(
    (clientX: number, clientY: number) => {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      if (splitOrientation === "vertical") {
        const ratio = (clientX - rect.left) / rect.width;
        onSplitPositionChange(ratio);
      } else {
        const ratio = (clientY - rect.top) / rect.height;
        onSplitPositionChange(ratio);
      }
    },
    [splitOrientation, onSplitPositionChange],
  );

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientCoords(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    updateFromClientCoords(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleDividerKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 0.1 : 0.03;
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      onSplitPositionChange(splitPosition - step);
    } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      onSplitPositionChange(splitPosition + step);
    }
  };

  const leftRes = dataset ? resolveObservationForYear(dataset.epochs, selectedYear) : null;
  const rightRes = dataset ? resolveObservationForYear(dataset.epochs, comparisonYear) : null;

  const pct = `${(splitPosition * 100).toFixed(2)}%`;
  const leftClipPath =
    splitOrientation === "vertical"
      ? `inset(0 ${((1 - splitPosition) * 100).toFixed(2)}% 0 0)`
      : `inset(0 0 ${((1 - splitPosition) * 100).toFixed(2)}% 0)`;

  const rightClipPath =
    splitOrientation === "vertical"
      ? `inset(0 0 0 ${pct})`
      : `inset(${pct} 0 0 0)`;

  return (
    <div
      ref={containerRef}
      className="ge-split-container"
      data-testid="time-split-view"
    >
      {/* Pane B (Right / Bottom — Comparison Year) */}
      <div className="ge-split-pane" style={{ clipPath: rightClipPath }}>
        <GhostMapPane
          paneId="split-right"
          dataset={dataset}
          mode="split"
          year={comparisonYear}
          comparisonYear={selectedYear}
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
          initialCenter={initialCenter}
          initialZoom={initialZoom}
          isPrimary={false}
          showControls={true}
          onMapReady={handleRightReady}
          onMapDestroy={() => {
            rightMapRef.current = null;
          }}
          onSelectStructure={onSelectStructure}
          onSelectPhoto={onSelectPhoto}
          onTriggerXRay={onTriggerXRay}
          onCursorMove={onCursorMove}
          onHoverChange={onHoverChange}
        />
      </div>

      {/* Pane A (Left / Top — Selected Year) */}
      <div className="ge-split-pane" style={{ clipPath: leftClipPath }}>
        <GhostMapPane
          paneId="split-left"
          dataset={dataset}
          mode="split"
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
          selectedPlaceId={selectedPlaceId}
          selectedStructureId={selectedStructureId}
          highlightedEntityIds={highlightedEntityIds}
          xrayModeActive={xrayModeActive}
          xrayPoint={xrayPoint}
          xrayRadiusMeters={xrayRadiusMeters}
          cameraTarget={cameraTarget}
          initialCenter={initialCenter}
          initialZoom={initialZoom}
          isPrimary={true}
          showControls={false}
          onMapReady={handleLeftReady}
          onMapDestroy={() => {
            leftMapRef.current = null;
          }}
          onSelectStructure={onSelectStructure}
          onSelectPhoto={onSelectPhoto}
          onTriggerXRay={onTriggerXRay}
          onBoundsChange={onBoundsChange}
          onViewportChange={onViewportChange}
          onCursorMove={onCursorMove}
          onHoverChange={onHoverChange}
        />
      </div>

      {/* Draggable Brass Hairline Divider */}
      <div
        role="slider"
        tabIndex={0}
        aria-label="Time split comparison divider"
        aria-orientation={splitOrientation}
        aria-valuemin={5}
        aria-valuemax={95}
        aria-valuenow={Math.round(splitPosition * 100)}
        data-testid="split-divider"
        className={
          splitOrientation === "vertical"
            ? "ge-split-divider-vertical"
            : "ge-split-divider-horizontal"
        }
        style={splitOrientation === "vertical" ? { left: pct } : { top: pct }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onKeyDown={handleDividerKeyDown}
      >
        <div className="ge-split-handle" title="Drag to compare historical epochs">
          {splitOrientation === "vertical" ? (
            <GripVertical size={16} aria-hidden="true" />
          ) : (
            <GripHorizontal size={16} aria-hidden="true" />
          )}
        </div>
      </div>

      {/* Crisp Epoch Badges & Orientation Toggle — flex-centered so badges never overlap */}
      <div className="ge-split-badges-bar">
        <div
          className="ge-instrument ge-split-badge-chip"
          data-testid="split-badge-left"
          style={{ borderColor: "var(--border-brass)" }}
        >
          <span style={{ color: "var(--text-secondary)", marginRight: 5 }}>
            {splitOrientation === "vertical" ? "LEFT" : "TOP"}
          </span>
          <strong>{selectedYear}</strong>
          {leftRes?.matchedEpoch ? (
            <span className="ge-split-badge-label" style={{ color: "var(--accent-evidence)", marginLeft: 5 }}>
              · {leftRes.matchedEpoch.label}
            </span>
          ) : null}
        </div>

        <div style={{ pointerEvents: "auto", flexShrink: 0 }}>
          <InstrumentButton
            variant="icon"
            title={
              splitOrientation === "vertical"
                ? "Switch to horizontal split"
                : "Switch to vertical split"
            }
            aria-label="Toggle split orientation"
            onClick={() =>
              onSplitOrientationChange(splitOrientation === "vertical" ? "horizontal" : "vertical")
            }
          >
            {splitOrientation === "vertical" ? <Rows2 size={14} /> : <Columns2 size={14} />}
          </InstrumentButton>
        </div>

        <div
          className="ge-instrument ge-split-badge-chip"
          data-testid="split-badge-right"
          style={{ borderColor: "rgba(125, 156, 145, 0.45)" }}
        >
          <span style={{ color: "var(--text-secondary)", marginRight: 5 }}>
            {splitOrientation === "vertical" ? "RIGHT" : "BOTTOM"}
          </span>
          <strong>{comparisonYear}</strong>
          {rightRes?.matchedEpoch ? (
            <span className="ge-split-badge-label" style={{ color: "var(--status-surviving)", marginLeft: 5 }}>
              · {rightRes.matchedEpoch.label}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
