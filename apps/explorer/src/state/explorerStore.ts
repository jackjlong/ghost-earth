import { create } from "zustand";
import type { BBox, GhostEarthDataset, LonLat } from "@ghost-earth/domain";
import type { UrbanChangeClassification } from "@ghost-earth/spatial-engine";
import { shouldEnableOnlineTilesByDefault } from "../features/map/basemapStyle";

export type ExplorerMode = "archive" | "split" | "ghost" | "reconstruction" | "change";
export type SplitOrientation = "vertical" | "horizontal";
export type RightPanelTab = "dossier" | "xray" | "ask" | "lineage" | "morphology" | "browse";

export interface CameraTarget {
  lon: number;
  lat: number;
  zoom?: number;
  pitch?: number;
  bearing?: number;
  nonce: number;
}

export type CameraTargetInput = Omit<CameraTarget, "nonce">;

export interface SelectionOptions {
  openDossier?: boolean;
  fly?: boolean;
}

export interface ExplorerState {
  // Dataset lifecycle
  dataset: GhostEarthDataset | null;
  loading: boolean;
  error: string | null;
  loadDataset: () => Promise<void>;

  // Spatial viewing mode & temporal navigation
  mode: ExplorerMode;
  selectedYear: number;
  comparisonYear: number;
  splitPosition: number;
  splitOrientation: SplitOrientation;
  isPlaying: boolean;
  togglePlayback: () => void;
  setIsPlaying: (playing: boolean) => void;

  // Map layers & archival overlay controls
  activeSheetIds: string[];
  sheetsInitialized: boolean;
  historicalOpacity: number;
  showSheetBoundaries: boolean;
  showCoverageMask: boolean;
  showGhostFootprints: boolean;
  showPhotographs: boolean;
  showInfrastructure: boolean;
  showResearchGaps: boolean;
  includeOnlineTiles: boolean;
  layerNavOpen: boolean;

  /** Empty = show all change types. Non-empty = keep only these classifications on the map. */
  changeThemeFilters: UrbanChangeClassification[];
  toggleChangeThemeFilter: (type: UrbanChangeClassification) => void;
  clearChangeThemeFilters: () => void;
  setChangeThemeFilters: (types: UrbanChangeClassification[]) => void;

  // Entity selection & investigative drawers
  selectedPlaceId: string | null;
  selectedStructureId: string | null;
  selectedPhotoId: string | null;
  highlightedEntityIds: string[];
  hoveredEntityId: string | null;
  activeRightPanel: RightPanelTab | null;

  // Spatial X-Ray state
  xrayModeActive: boolean;
  xrayPoint: LonLat | null;
  xrayRadiusMeters: number;

  // Evidence Lens modal state
  evidenceLensClaimId: string | null;

  // Opening choreographed experience
  introActive: boolean;
  dismissIntro: () => void;

  // Map camera & viewport sync
  cameraTarget: CameraTarget | null;
  flyTo: (target: CameraTargetInput) => void;
  lastViewport: { center: LonLat; zoom: number; bearing: number; pitch: number } | null;
  setLastViewport: (vp: { center: LonLat; zoom: number; bearing: number; pitch: number }) => void;
  mapBounds: BBox | null;
  setMapBounds: (bounds: BBox | null) => void;
  cursorCoords: LonLat | null;
  setCursorCoords: (coords: LonLat | null) => void;

  // Actions & setters
  selectPlace: (placeId: string | null, options?: SelectionOptions) => void;
  selectStructure: (structureId: string | null, options?: SelectionOptions) => void;
  selectPhoto: (photoId: string | null) => void;
  triggerXRay: (point: LonLat) => void;
  setXRayModeActive: (active: boolean) => void;
  toggleXRayMode: () => void;
  setXRayRadiusMeters: (radiusMeters: number) => void;
  openEvidenceLens: (claimId: string | null) => void;
  openRightPanel: (panel: RightPanelTab) => void;
  closeRightPanel: () => void;
  setMode: (mode: ExplorerMode) => void;
  setSelectedYear: (year: number) => void;
  setComparisonYear: (year: number) => void;
  setSplitPosition: (position: number) => void;
  setSplitOrientation: (orientation: SplitOrientation) => void;
  setHistoricalOpacity: (opacity: number) => void;
  setActiveSheetIds: (sheetIds: string[]) => void;
  toggleSheetId: (sheetId: string) => void;
  setLayerNavOpen: (open: boolean) => void;
  toggleLayerNav: () => void;
  setShowSheetBoundaries: (show: boolean) => void;
  setShowCoverageMask: (show: boolean) => void;
  setShowGhostFootprints: (show: boolean) => void;
  setShowPhotographs: (show: boolean) => void;
  setShowInfrastructure: (show: boolean) => void;
  setShowResearchGaps: (show: boolean) => void;
  setIncludeOnlineTiles: (enabled: boolean) => void;
  setHighlightedEntityIds: (entityIds: string[]) => void;
  setHoveredEntityId: (entityId: string | null) => void;
  syncFromUrl: () => void;
  syncToUrl: () => void;
}

const VALID_MODES: ReadonlySet<ExplorerMode> = new Set([
  "archive",
  "split",
  "ghost",
  "reconstruction",
  "change",
]);

const VALID_PANELS: ReadonlySet<RightPanelTab> = new Set([
  "dossier",
  "xray",
  "ask",
  "lineage",
  "morphology",
  "browse",
]);

let cameraNonceCounter = 1;
let hasExplicitComparisonYearFromUrl = false;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isNarrowViewport(): boolean {
  if (typeof window === "undefined") return false;
  return window.innerWidth < 960;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function parseUrlInitialFlags(): {
  hasDeepLink: boolean;
  year?: number;
  compareYear?: number;
  mode?: ExplorerMode;
  placeId?: string;
  structureId?: string;
  panel?: RightPanelTab;
  skipIntro: boolean;
} {
  if (typeof window === "undefined") {
    return { hasDeepLink: false, skipIntro: false };
  }
  const params = new URLSearchParams(window.location.search);
  const yearRaw = params.get("year");
  const compareRaw = params.get("compare");
  const modeRaw = params.get("mode");
  const placeRaw = params.get("place");
  const structureRaw = params.get("structure");
  const panelRaw = params.get("panel");
  const skipIntroParam = params.get("skipIntro");
  const introParam = params.get("intro");
  const explicitShowIntro = introParam === "1" || introParam === "true";
  const explicitSkipIntro =
    skipIntroParam === "1" ||
    skipIntroParam === "true" ||
    introParam === "0" ||
    introParam === "false";

  const yearParsed = yearRaw !== null ? Number.parseInt(yearRaw, 10) : NaN;
  const compareParsed = compareRaw !== null ? Number.parseInt(compareRaw, 10) : NaN;

  const year = Number.isFinite(yearParsed) && yearParsed >= 1850 && yearParsed <= 2035 ? yearParsed : undefined;
  const compareYear =
    Number.isFinite(compareParsed) && compareParsed >= 1850 && compareParsed <= 2035
      ? compareParsed
      : undefined;
  const mode =
    modeRaw && VALID_MODES.has(modeRaw as ExplorerMode) ? (modeRaw as ExplorerMode) : undefined;
  const panel =
    panelRaw && VALID_PANELS.has(panelRaw as RightPanelTab)
      ? (panelRaw as RightPanelTab)
      : undefined;
  const placeId = placeRaw && placeRaw.trim().length > 0 ? placeRaw.trim() : undefined;
  const structureId =
    structureRaw && structureRaw.trim().length > 0 ? structureRaw.trim() : undefined;

  const hasDeepLink = Boolean(
    year !== undefined ||
      compareYear !== undefined ||
      mode !== undefined ||
      placeId !== undefined ||
      structureId !== undefined ||
      panel !== undefined,
  );
  const skipIntro =
    !explicitShowIntro &&
    (hasDeepLink || explicitSkipIntro || prefersReducedMotion());

  return {
    hasDeepLink,
    year,
    compareYear,
    mode,
    placeId,
    structureId,
    panel,
    skipIntro,
  };
}

const initialUrl = parseUrlInitialFlags();
if (initialUrl.compareYear !== undefined) {
  hasExplicitComparisonYearFromUrl = true;
}

export const useExplorerStore = create<ExplorerState>((set, get) => ({
  dataset: null,
  loading: false,
  error: null,

  mode: initialUrl.mode ?? "archive",
  // First paint is today’s city; 1958 remains the widest historical sheet once the visitor travels.
  selectedYear: initialUrl.year ?? 2026,
  comparisonYear: initialUrl.compareYear ?? 2026,
  splitPosition: 0.5,
  splitOrientation: "vertical",
  isPlaying: false,

  activeSheetIds: [],
  sheetsInitialized: false,
  historicalOpacity: 0.85,
  showSheetBoundaries: true,
  showCoverageMask: false,
  showGhostFootprints: true,
  showPhotographs: true,
  showInfrastructure: true,
  showResearchGaps: false,
  includeOnlineTiles: shouldEnableOnlineTilesByDefault(),
  layerNavOpen: !isNarrowViewport(),

  changeThemeFilters: [],
  toggleChangeThemeFilter: (type) => {
    set((state) => {
      const current = state.changeThemeFilters;
      if (current.length === 0) {
        return { changeThemeFilters: [type] };
      }
      if (current.includes(type)) {
        return { changeThemeFilters: current.filter((t) => t !== type) };
      }
      return { changeThemeFilters: [...current, type] };
    });
  },
  clearChangeThemeFilters: () => {
    set({ changeThemeFilters: [] });
  },
  setChangeThemeFilters: (types) => {
    set({ changeThemeFilters: types });
  },

  selectedPlaceId: initialUrl.placeId ?? null,
  selectedStructureId: initialUrl.structureId ?? null,
  selectedPhotoId: null,
  highlightedEntityIds: [],
  hoveredEntityId: null,
  activeRightPanel:
    initialUrl.panel ??
    (initialUrl.placeId || initialUrl.structureId ? "dossier" : null),

  xrayModeActive: false,
  xrayPoint: null,
  xrayRadiusMeters: 65,

  evidenceLensClaimId: null,

  introActive: !initialUrl.skipIntro,

  cameraTarget: null,
  lastViewport: null,
  mapBounds: null,
  cursorCoords: null,

  loadDataset: async () => {
    const { loading, dataset } = get();
    if (loading || dataset) return;

    set({ loading: true, error: null });
    try {
      const response = await fetch("/datasets/dallas-core.json", {
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        throw new Error(`Failed to load dataset (HTTP ${response.status})`);
      }
      const parsed = (await response.json()) as GhostEarthDataset;
      const allSheetIds = parsed.mapSheets.map((sheet) => sheet.id);
      const baselineEpoch =
        parsed.epochs.find((epoch) => epoch.isBaseline) ??
        [...parsed.epochs].sort((a, b) => b.year - a.year)[0];

      const currentState = get();
      let resolvedPlaceId = currentState.selectedPlaceId;
      let resolvedStructureId = currentState.selectedStructureId;
      let deepLinkCamera: CameraTarget | null = currentState.cameraTarget;

      if (resolvedStructureId) {
        const structure = parsed.structures.find((s) => s.id === resolvedStructureId);
        if (structure) {
          resolvedPlaceId = structure.placeId;
          cameraNonceCounter += 1;
          deepLinkCamera = {
            lon: structure.centroid[0],
            lat: structure.centroid[1],
            zoom: 17.2,
            nonce: cameraNonceCounter,
          };
        }
      } else if (resolvedPlaceId) {
        const place = parsed.places.find((p) => p.id === resolvedPlaceId);
        if (place) {
          const matchingStruct = parsed.structures.find((s) => s.placeId === place.id);
          resolvedStructureId = matchingStruct?.id ?? null;
          cameraNonceCounter += 1;
          deepLinkCamera = {
            lon: place.centroid[0],
            lat: place.centroid[1],
            zoom: 17.0,
            nonce: cameraNonceCounter,
          };
        }
      }

      set({
        dataset: parsed,
        loading: false,
        error: null,
        activeSheetIds: allSheetIds,
        sheetsInitialized: true,
        comparisonYear:
          !hasExplicitComparisonYearFromUrl && baselineEpoch
            ? baselineEpoch.year
            : currentState.comparisonYear,
        selectedPlaceId: resolvedPlaceId,
        selectedStructureId: resolvedStructureId,
        cameraTarget: deepLinkCamera,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown dataset loading error";
      set({ loading: false, error: message });
    }
  },

  togglePlayback: () => {
    set((state) => ({ isPlaying: !state.isPlaying }));
  },

  setIsPlaying: (playing) => {
    set({ isPlaying: playing });
  },

  dismissIntro: () => {
    set({ introActive: false });
  },

  flyTo: (target) => {
    cameraNonceCounter += 1;
    set({
      cameraTarget: {
        ...target,
        nonce: cameraNonceCounter,
      },
    });
  },

  setLastViewport: (vp) => {
    set({ lastViewport: vp });
  },

  setMapBounds: (bounds) => {
    set({ mapBounds: bounds });
  },

  setCursorCoords: (coords) => {
    set({ cursorCoords: coords });
  },

  selectPlace: (placeId, options) => {
    const { dataset, flyTo, syncToUrl } = get();
    if (!placeId) {
      set({ selectedPlaceId: null, selectedStructureId: null });
      syncToUrl();
      return;
    }

    const place = dataset?.places.find((p) => p.id === placeId);
    const linkedStructure = dataset?.structures.find(
      (s) => s.placeId === placeId && s.reviewStatus !== "rejected",
    );

    const openDossier = options?.openDossier !== false;
    set((state) => ({
      selectedPlaceId: placeId,
      selectedStructureId: linkedStructure?.id ?? null,
      activeRightPanel: openDossier ? "dossier" : state.activeRightPanel,
      layerNavOpen: isNarrowViewport() && openDossier ? false : state.layerNavOpen,
    }));

    if (place && options?.fly !== false) {
      flyTo({
        lon: place.centroid[0],
        lat: place.centroid[1],
        zoom: 17.1,
      });
    }
    syncToUrl();
  },

  selectStructure: (structureId, options) => {
    const { dataset, flyTo, syncToUrl } = get();
    if (!structureId) {
      set({ selectedStructureId: null });
      syncToUrl();
      return;
    }

    const structure = dataset?.structures.find((s) => s.id === structureId);
    const openDossier = options?.openDossier !== false;
    set((state) => ({
      selectedStructureId: structureId,
      selectedPlaceId: structure?.placeId ?? state.selectedPlaceId,
      activeRightPanel: openDossier ? "dossier" : state.activeRightPanel,
      layerNavOpen: isNarrowViewport() && openDossier ? false : state.layerNavOpen,
    }));

    if (structure && options?.fly !== false) {
      flyTo({
        lon: structure.centroid[0],
        lat: structure.centroid[1],
        zoom: 17.3,
      });
    }
    syncToUrl();
  },

  selectPhoto: (photoId) => {
    set({ selectedPhotoId: photoId });
  },

  triggerXRay: (point) => {
    set((state) => ({
      xrayPoint: point,
      activeRightPanel: "xray",
      layerNavOpen: isNarrowViewport() ? false : state.layerNavOpen,
    }));
  },

  setXRayModeActive: (active) => {
    set((state) => ({
      xrayModeActive: active,
      activeRightPanel: active && state.xrayPoint ? "xray" : state.activeRightPanel,
      layerNavOpen: active ? false : state.layerNavOpen,
    }));
  },

  toggleXRayMode: () => {
    set((state) => {
      const next = !state.xrayModeActive;
      return {
        xrayModeActive: next,
        activeRightPanel: next ? "xray" : state.activeRightPanel,
        layerNavOpen: next ? false : state.layerNavOpen,
      };
    });
  },

  setXRayRadiusMeters: (radiusMeters) => {
    set({ xrayRadiusMeters: clamp(Math.round(radiusMeters), 15, 250) });
  },

  openEvidenceLens: (claimId) => {
    set({ evidenceLensClaimId: claimId });
  },

  openRightPanel: (panel) => {
    set((state) => ({
      activeRightPanel: panel,
      layerNavOpen: isNarrowViewport() ? false : state.layerNavOpen,
    }));
  },

  closeRightPanel: () => {
    set({ activeRightPanel: null });
  },

  setMode: (mode) => {
    set((state) => ({
      mode,
      showCoverageMask: mode === "change" ? true : state.showCoverageMask,
      // Discover emphasizes vanished footprints + archival photographs.
      showGhostFootprints: mode === "ghost" ? true : state.showGhostFootprints,
      showPhotographs: mode === "ghost" ? true : state.showPhotographs,
      showInfrastructure: mode === "ghost" ? true : state.showInfrastructure,
      // Theme chips only apply in Change mode.
      changeThemeFilters: mode === "change" ? state.changeThemeFilters : [],
    }));
    get().syncToUrl();
  },

  setSelectedYear: (year) => {
    const clamped = clamp(Math.round(year), 1850, 2035);
    set({ selectedYear: clamped });
    get().syncToUrl();
  },

  setComparisonYear: (year) => {
    hasExplicitComparisonYearFromUrl = true;
    const clamped = clamp(Math.round(year), 1850, 2035);
    set({ comparisonYear: clamped });
    get().syncToUrl();
  },

  setSplitPosition: (position) => {
    set({ splitPosition: clamp(position, 0.05, 0.95) });
  },

  setSplitOrientation: (orientation) => {
    set({ splitOrientation: orientation });
  },

  setHistoricalOpacity: (opacity) => {
    set({ historicalOpacity: clamp(opacity, 0, 1) });
  },

  setActiveSheetIds: (sheetIds) => {
    set({ activeSheetIds: sheetIds, sheetsInitialized: true });
  },

  toggleSheetId: (sheetId) => {
    set((state) => {
      const exists = state.activeSheetIds.includes(sheetId);
      return {
        sheetsInitialized: true,
        activeSheetIds: exists
          ? state.activeSheetIds.filter((id) => id !== sheetId)
          : [...state.activeSheetIds, sheetId],
      };
    });
  },

  setLayerNavOpen: (open) => {
    set((state) => ({
      layerNavOpen: open,
      activeRightPanel: isNarrowViewport() && open ? null : state.activeRightPanel,
    }));
  },

  toggleLayerNav: () => {
    const { layerNavOpen, setLayerNavOpen } = get();
    setLayerNavOpen(!layerNavOpen);
  },

  setShowSheetBoundaries: (show) => set({ showSheetBoundaries: show }),
  setShowCoverageMask: (show) => set({ showCoverageMask: show }),
  setShowGhostFootprints: (show) => set({ showGhostFootprints: show }),
  setShowPhotographs: (show) => set({ showPhotographs: show }),
  setShowInfrastructure: (show) => set({ showInfrastructure: show }),
  setShowResearchGaps: (show) => set({ showResearchGaps: show }),
  setIncludeOnlineTiles: (enabled) => set({ includeOnlineTiles: enabled }),

  setHighlightedEntityIds: (entityIds) => set({ highlightedEntityIds: entityIds }),
  setHoveredEntityId: (entityId) => set({ hoveredEntityId: entityId }),

  syncFromUrl: () => {
    const parsed = parseUrlInitialFlags();
    const { dataset } = get();
    const patch: Partial<ExplorerState> = {};

    if (parsed.year !== undefined) patch.selectedYear = parsed.year;
    if (parsed.compareYear !== undefined) {
      hasExplicitComparisonYearFromUrl = true;
      patch.comparisonYear = parsed.compareYear;
    }
    if (parsed.mode !== undefined) patch.mode = parsed.mode;
    if (parsed.placeId !== undefined) {
      patch.selectedPlaceId = parsed.placeId;
      patch.activeRightPanel = parsed.panel ?? "dossier";
      if (dataset) {
        const place = dataset.places.find((p) => p.id === parsed.placeId);
        const struct = dataset.structures.find((s) => s.placeId === parsed.placeId);
        if (struct) patch.selectedStructureId = struct.id;
        if (place) {
          cameraNonceCounter += 1;
          patch.cameraTarget = {
            lon: place.centroid[0],
            lat: place.centroid[1],
            zoom: 17.0,
            nonce: cameraNonceCounter,
          };
        }
      }
    }
    if (parsed.structureId !== undefined) {
      patch.selectedStructureId = parsed.structureId;
      patch.activeRightPanel = parsed.panel ?? "dossier";
      if (dataset) {
        const struct = dataset.structures.find((s) => s.id === parsed.structureId);
        if (struct) {
          patch.selectedPlaceId = struct.placeId;
          cameraNonceCounter += 1;
          patch.cameraTarget = {
            lon: struct.centroid[0],
            lat: struct.centroid[1],
            zoom: 17.3,
            nonce: cameraNonceCounter,
          };
        }
      }
    }
    if (parsed.panel !== undefined) patch.activeRightPanel = parsed.panel;
    if (parsed.skipIntro) patch.introActive = false;

    if (Object.keys(patch).length > 0) {
      set(patch);
    }
  },

  syncToUrl: () => {
    if (typeof window === "undefined") return;
    const state = get();
    const params = new URLSearchParams(window.location.search);
    params.set("city", state.dataset?.city.id ?? "dallas");
    params.set("year", String(state.selectedYear));
    params.set("mode", state.mode);

    if (state.mode === "split" || state.mode === "change") {
      params.set("compare", String(state.comparisonYear));
    } else {
      params.delete("compare");
    }

    if (state.selectedPlaceId) {
      params.set("place", state.selectedPlaceId);
    } else {
      params.delete("place");
    }

    if (state.selectedStructureId) {
      params.set("structure", state.selectedStructureId);
    } else {
      params.delete("structure");
    }

    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    window.history.replaceState(null, "", nextUrl);
  },
}));
