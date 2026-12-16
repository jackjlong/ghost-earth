import { useEffect, useMemo, useRef, useState } from "react";
import type { Feature, FeatureCollection } from "geojson";
import maplibregl, { type GeoJSONSource, type MapMouseEvent } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { BBox, GhostEarthDataset, LonLat } from "@ghost-earth/domain";
import type { CameraTarget, ExplorerMode } from "../../state/explorerStore";
import {
  createOfflineDraftingBasemapStyle,
  DALLAS_STREET_CORRIDORS,
  OPENFREEMAP_DARK_STYLE_URL,
} from "./basemapStyle";
import type { ExpressionSpecification, StyleSpecification } from "maplibre-gl";
import { registerArchivalHatchPatterns } from "./hatchPatterns";
import {
  buildContemporaryContextGeoJSON,
  buildCoverageMaskGeoJSON,
  buildInfrastructureGeoJSON,
  buildPhotoMarkersAndConesGeoJSON,
  buildResearchGapMaskGeoJSON,
  buildSheetBoundariesGeoJSON,
  buildStructuresGeoJSON,
  buildUrbanChangeGeoJSON,
  buildXRayOverlayGeoJSON,
  getActiveEpochSheets,
} from "./mapDataBuilders";
import {
  resolveBaselineYear,
  resolveReconstructionVisibility,
} from "./reconstructionVisibility";
import { buildMapCalloutModel } from "./mapCallout";
import "./mapCallout.css";
import { featureMatchesThemeFilters } from "./themeChips";
import type { UrbanChangeClassification } from "@ghost-earth/spatial-engine";

export interface HoverTooltipData {
  x: number;
  y: number;
  title: string;
  kicker: string;
  detail: string;
  accentColor: string;
}

export interface GhostMapPaneProps {
  paneId: string;
  dataset: GhostEarthDataset | null;
  mode: ExplorerMode;
  year: number;
  comparisonYear: number;
  activeSheetIds: readonly string[];
  sheetsInitialized?: boolean;
  historicalOpacity: number;
  showSheetBoundaries: boolean;
  showCoverageMask: boolean;
  showGhostFootprints: boolean;
  showPhotographs: boolean;
  showInfrastructure: boolean;
  showResearchGaps: boolean;
  includeOnlineTiles: boolean;
  /** Empty = all change types. Non-empty = filter change layer to these classifications. */
  changeThemeFilters?: readonly UrbanChangeClassification[];
  selectedPlaceId: string | null;
  selectedStructureId: string | null;
  highlightedEntityIds: readonly string[];
  xrayModeActive: boolean;
  xrayPoint: LonLat | null;
  xrayRadiusMeters: number;
  cameraTarget: CameraTarget | null;
  isPrimary?: boolean;
  showControls?: boolean;
  initialCenter?: LonLat;
  initialZoom?: number;
  initialBearing?: number;
  initialPitch?: number;
  onMapReady?: (map: maplibregl.Map) => void;
  onMapDestroy?: () => void;
  onViewportChange?: (vp: { center: LonLat; zoom: number; bearing: number; pitch: number }) => void;
  onSelectStructure?: (structureId: string) => void;
  onSelectPhoto?: (photoId: string) => void;
  onTriggerXRay?: (point: LonLat) => void;
  onBoundsChange?: (bounds: BBox) => void;
  onCursorMove?: (coords: LonLat | null) => void;
  onHoverChange?: (tooltip: HoverTooltipData | null) => void;
}

const DEFAULT_CENTER: LonLat = [-96.805, 32.8];
const DEFAULT_ZOOM = 12.4;

/** Mode IV — city-scale pitched reconstruction (massing on archival / modern ground). */
export const RECONSTRUCTION_PITCH = 62;
export const RECONSTRUCTION_BEARING = -32;
/** Keep the camera pitched enough that extrusions read as volumes, not flat footprints. */
export const RECONSTRUCTION_MIN_PITCH = 54;
/** Floor zoom so massing reads as buildings, not sparse dots on a dark basemap. */
export const RECONSTRUCTION_MIN_ZOOM = 14.8;
/** Opening frame: downtown city scale with readable limestone volumes. */
export const RECONSTRUCTION_FRAME_ZOOM = 15.2;
export const RECONSTRUCTION_FRAME_CENTER: LonLat = [-96.8005, 32.7808];
export const RECONSTRUCTION_MAX_PITCH = 72;
/** Researched structure names fade in on zoom — not labels alone without extrusions. */
export const RECONSTRUCTION_LABEL_MIN_ZOOM = 15.0;

const EMPTY_FC: FeatureCollection = { type: "FeatureCollection", features: [] };

/**
 * MapLibre rejects data-driven stops on fill-extrusion-opacity (layer is dropped).
 * Honesty levels therefore use separate layers with zoom-only constant opacities.
 */
export const STRUCTURE_EXTRUSION_LAYERS = [
  {
    id: "ge-structures-extrusion-documented",
    heightClass: "documented",
    color: "#e4ddd0",
    opacity: [0.78, 0.92, 0.98] as const,
  },
  {
    id: "ge-structures-extrusion-estimated",
    heightClass: "estimated",
    color: "#d8d0c2",
    opacity: [0.64, 0.82, 0.92] as const,
  },
  {
    id: "ge-structures-extrusion-illustrative",
    heightClass: "illustrative",
    color: "#c9c4b8",
    opacity: [0.42, 0.58, 0.72] as const,
  },
  {
    id: "ge-structures-extrusion-unknown",
    heightClass: "unknown",
    color: "#bbb6aa",
    opacity: [0.38, 0.52, 0.66] as const,
  },
] as const;

/** Zoom-only opacity stops — never nest data-driven `match`/`get` (MapLibre drops the layer). */
export function buildStructureExtrusionOpacity(
  opacity: readonly [number, number, number],
): ExpressionSpecification {
  return [
    "interpolate",
    ["linear"],
    ["zoom"],
    13.2,
    opacity[0],
    15.2,
    opacity[1],
    17.5,
    opacity[2],
  ];
}

/** True if any nested expression uses data-driven `match` or `get`. */
function containsDataDrivenLookup(value: unknown): boolean {
  if (!Array.isArray(value)) return false;
  const op = value[0];
  if (op === "match" || op === "get") return true;
  return value.some((child) => containsDataDrivenLookup(child));
}

/**
 * True only for zoom interpolations whose opacity outputs are finite numbers.
 * Rejects data-driven `match`/`get` in any opacity stop, including nested forms.
 */
export function isZoomOnlyOpacityExpression(expr: unknown): boolean {
  if (!Array.isArray(expr) || expr[0] !== "interpolate") return false;
  if (!Array.isArray(expr[2]) || expr[2][0] !== "zoom") return false;
  // stops: ["interpolate", ["linear"], ["zoom"], z0, o0, z1, o1, ...]
  if (expr.length < 5 || (expr.length - 3) % 2 !== 0) return false;
  for (let i = 3; i < expr.length; i += 2) {
    const zoomInput = expr[i];
    const opacityOutput = expr[i + 1];
    if (typeof zoomInput !== "number" || !Number.isFinite(zoomInput)) return false;
    if (typeof opacityOutput !== "number" || !Number.isFinite(opacityOutput)) return false;
    if (containsDataDrivenLookup(opacityOutput)) return false;
  }
  return true;
}

/** First researched extrusion id — used as the beforeId anchor for city fabric. */
const STRUCTURE_EXTRUSION_ANCHOR_ID = STRUCTURE_EXTRUSION_LAYERS[0].id;

const INTERACTIVE_LAYER_IDS = [
  "ge-photo-points",
  "ge-landmark-pins",
  "ge-change-demolished-hatch",
  "ge-change-unobserved-hatch",
  "ge-change-fill",
  ...STRUCTURE_EXTRUSION_LAYERS.map((layer) => layer.id),
  "ge-structures-vanished-hatch",
  "ge-structures-altered-hatch",
  "ge-structures-fill",
  "ge-infrastructure-line",
] as const;

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function effectiveRasterOpacity(mode: ExplorerMode, baseOpacity: number): number {
  switch (mode) {
    case "archive":
    case "split":
      return baseOpacity;
    case "ghost":
      return Math.min(baseOpacity, 0.45);
    case "reconstruction":
      // Archival aerial / topo is the ground plane of the place — keep it readable.
      // Extrusions sit on top; modern highways are dimmed separately in reconstruction.
      return Math.min(Math.max(baseOpacity, 0.62), 0.86);
    case "change":
      return Math.min(baseOpacity, 0.3);
  }
}

function reconstructionCameraNeedsNudge(pitch: number): boolean {
  return pitch < RECONSTRUCTION_MIN_PITCH;
}

function applyReconstructionCameraLimits(map: maplibregl.Map): void {
  map.setMinPitch(RECONSTRUCTION_MIN_PITCH);
  map.setMaxPitch(RECONSTRUCTION_MAX_PITCH);
}

function clearReconstructionCameraLimits(map: maplibregl.Map): void {
  map.setMinPitch(0);
  map.setMaxPitch(65);
}

function statusAccentColor(status: string): string {
  switch (status) {
    case "vanished":
    case "demolished":
      return "var(--status-vanished)";
    case "surviving":
    case "constructed":
      return "var(--status-surviving)";
    case "altered":
    case "expanded":
    case "reduced":
    case "use_changed":
      return "var(--status-altered)";
    default:
      return "var(--accent-spatial)";
  }
}

function buildResearchedPinsGeoJSON(
  dataset: GhostEarthDataset,
  selectedStructureId: string | null,
  selectedPlaceId: string | null,
): FeatureCollection {
  const features: Feature[] = [];
  for (const s of dataset.structures) {
    if (s.reviewStatus === "rejected") continue;
    if (s.confidence.sourceReliability === "contemporary_survey" && s.status !== "vanished") {
      continue;
    }
    features.push({
      type: "Feature",
      properties: {
        id: s.id,
        placeId: s.placeId,
        name: s.name,
        status: s.status,
        intervalLabel: s.temporalBounds.displayLabel ?? "",
        isSelected: s.id === selectedStructureId || s.placeId === selectedPlaceId,
      },
      geometry: {
        type: "Point",
        coordinates: s.centroid,
      },
    });
  }
  return { type: "FeatureCollection", features };
}

function installOverlayLayers(map: maplibregl.Map): void {
  if (map.getSource("ge-contemporary-src")) return;

  // Contemporary footprint baseline (under historical rasters)
  map.addSource("ge-contemporary-src", { type: "geojson", data: EMPTY_FC });
  map.addLayer({
    id: "ge-contemporary-fill",
    type: "fill",
    source: "ge-contemporary-src",
    paint: {
      "fill-color": "#1c241f",
      "fill-opacity": 0.78,
    },
  });
  map.addLayer({
    id: "ge-contemporary-line",
    type: "line",
    source: "ge-contemporary-src",
    paint: {
      "line-color": "rgba(232, 230, 219, 0.14)",
      "line-width": 0.9,
    },
  });

  // Deterministic anchor: all dynamic historical map sheet image layers insert directly BEFORE this layer.
  map.addSource("ge-vector-anchor-src", { type: "geojson", data: EMPTY_FC });
  map.addLayer({
    id: "ge-vector-anchor",
    type: "circle",
    source: "ge-vector-anchor-src",
    paint: { "circle-radius": 0, "circle-opacity": 0 },
  });

  // Research gaps (areas outside epoch coverage)
  map.addSource("ge-research-gaps-src", { type: "geojson", data: EMPTY_FC });
  map.addLayer({
    id: "ge-research-gaps-fill",
    type: "fill",
    source: "ge-research-gaps-src",
    layout: { visibility: "none" },
    paint: {
      "fill-pattern": "ge-hatch-gap",
      "fill-opacity": 0.72,
    },
  });

  // Coverage mask polygon
  map.addSource("ge-coverage-mask-src", { type: "geojson", data: EMPTY_FC });
  map.addLayer({
    id: "ge-coverage-mask-fill",
    type: "fill",
    source: "ge-coverage-mask-src",
    layout: { visibility: "none" },
    paint: {
      "fill-color": "rgba(200, 164, 110, 0.08)",
    },
  });
  map.addLayer({
    id: "ge-coverage-mask-line",
    type: "line",
    source: "ge-coverage-mask-src",
    layout: { visibility: "none" },
    paint: {
      "line-color": "rgba(200, 164, 110, 0.65)",
      "line-width": 1.6,
      "line-dasharray": [5, 3],
    },
  });

  // Historical sheet boundaries
  map.addSource("ge-sheet-boundaries-src", { type: "geojson", data: EMPTY_FC });
  map.addLayer({
    id: "ge-sheet-boundaries-line",
    type: "line",
    source: "ge-sheet-boundaries-src",
    paint: {
      "line-color": "rgba(200, 164, 110, 0.72)",
      "line-width": 1.4,
      "line-dasharray": [6, 4],
    },
  });

  // Historical infrastructure (railways, river channels, viaducts)
  map.addSource("ge-infrastructure-src", { type: "geojson", data: EMPTY_FC });
  map.addLayer({
    id: "ge-infrastructure-poly",
    type: "fill",
    source: "ge-infrastructure-src",
    filter: ["==", ["geometry-type"], "Polygon"],
    paint: {
      "fill-color": [
        "match",
        ["get", "infrastructureType"],
        "river_channel",
        "rgba(95, 116, 127, 0.34)",
        "rgba(193, 108, 82, 0.22)",
      ],
    },
  });
  map.addLayer({
    id: "ge-infrastructure-line",
    type: "line",
    source: "ge-infrastructure-src",
    paint: {
      "line-color": [
        "match",
        ["get", "infrastructureType"],
        "river_channel",
        "#6e8b99",
        "levee",
        "#7d9c91",
        "viaduct",
        "#e4d9bf",
        "bridge",
        "#e4d9bf",
        "#c16c52",
      ],
      "line-width": [
        "match",
        ["get", "infrastructureType"],
        "river_channel",
        4.5,
        "viaduct",
        3,
        2.2,
      ],
      "line-dasharray": [3, 2],
      "line-opacity": 0.85,
    },
  });

  // Structure footprints (Archive, Split, Ghost, Reconstruction)
  map.addSource("ge-structures-src", { type: "geojson", data: EMPTY_FC });

  map.addLayer({
    id: "ge-structures-fill",
    type: "fill",
    source: "ge-structures-src",
    filter: ["in", ["get", "status"], ["literal", ["surviving", "unresolved"]]],
    paint: {
      "fill-color": [
        "match",
        ["get", "status"],
        "surviving",
        "#7d9c91",
        "unresolved",
        "#5f747f",
        "#7d9c91",
      ],
      "fill-opacity": 0.3,
    },
  });

  map.addLayer({
    id: "ge-structures-vanished-hatch",
    type: "fill",
    source: "ge-structures-src",
    filter: ["==", ["get", "status"], "vanished"],
    paint: {
      "fill-pattern": "ge-hatch-vanished",
      "fill-opacity": 0.78,
    },
  });

  map.addLayer({
    id: "ge-structures-altered-hatch",
    type: "fill",
    source: "ge-structures-src",
    filter: ["==", ["get", "status"], "altered"],
    paint: {
      "fill-pattern": "ge-hatch-altered",
      "fill-opacity": 0.65,
    },
  });

  map.addLayer({
    id: "ge-structures-outline",
    type: "line",
    source: "ge-structures-src",
    filter: ["!=", ["get", "status"], "unresolved"],
    paint: {
      "line-color": [
        "case",
        ["boolean", ["get", "isSelected"], false],
        "#e4d9bf",
        ["boolean", ["get", "isHighlighted"], false],
        "#f0d59c",
        [
          "match",
          ["get", "status"],
          "vanished",
          "#c16c52",
          "surviving",
          "#7d9c91",
          "altered",
          "#c8a46e",
          "#9ca49a",
        ],
      ],
      "line-width": [
        "case",
        ["boolean", ["get", "isSelected"], false],
        3.2,
        ["boolean", ["get", "isHighlighted"], false],
        2.6,
        ["boolean", ["get", "isResearched"], false],
        1.8,
        0.9,
      ],
      "line-opacity": [
        "case",
        ["boolean", ["get", "isSelected"], false],
        1,
        ["boolean", ["get", "isHighlighted"], false],
        0.95,
        ["boolean", ["get", "isResearched"], false],
        0.9,
        0.35,
      ],
    },
  });

  map.addLayer({
    id: "ge-structures-unresolved-dash",
    type: "line",
    source: "ge-structures-src",
    filter: ["==", ["get", "status"], "unresolved"],
    paint: {
      "line-color": [
        "case",
        ["boolean", ["get", "isSelected"], false],
        "#e4d9bf",
        "#5f747f",
      ],
      "line-width": 1.8,
      "line-dasharray": [3, 3],
    },
  });

  // Mode IV — researched massing.
  // Failure mode to avoid: sparse tan/orange/green boxes on a dark highway map.
  // One limestone family; honesty is opacity (split layers — MapLibre drops data-driven
  // fill-extrusion-opacity) and labels, not candy hues.
  for (const layer of STRUCTURE_EXTRUSION_LAYERS) {
    map.addLayer({
      id: layer.id,
      type: "fill-extrusion",
      source: "ge-structures-src",
      layout: { visibility: "none" },
      filter: [
        "all",
        ["==", ["get", "isActiveInYear"], true],
        ["==", ["get", "heightClass"], layer.heightClass],
      ],
      paint: {
        "fill-extrusion-color": [
          "case",
          ["boolean", ["get", "isSelected"], false],
          "#f2ebe0",
          ["boolean", ["get", "isHighlighted"], false],
          "#e8dfd0",
          layer.color,
        ],
        "fill-extrusion-height": ["get", "extrusionHeight"],
        "fill-extrusion-base": 0,
        "fill-extrusion-opacity": buildStructureExtrusionOpacity(layer.opacity),
        "fill-extrusion-vertical-gradient": true,
      },
    });
  }

  // Names resolve on zoom-in so a person can tell what a mass is and where it sits.
  map.addLayer({
    id: "ge-structures-3d-labels",
    type: "symbol",
    source: "ge-structures-src",
    minzoom: RECONSTRUCTION_LABEL_MIN_ZOOM,
    layout: {
      visibility: "none",
      "text-field": ["get", "name"],
      "text-font": ["Noto Sans Regular"],
      "text-size": [
        "interpolate",
        ["linear"],
        ["zoom"],
        RECONSTRUCTION_LABEL_MIN_ZOOM,
        11,
        16.5,
        13,
        18.5,
        15,
      ],
      "text-anchor": "center",
      "text-allow-overlap": false,
      "text-optional": true,
      "text-max-width": 10,
      "symbol-sort-key": ["-", ["to-number", ["get", "extrusionHeight"], 0]],
    },
    paint: {
      "text-color": "#f7f2e8",
      "text-halo-color": "rgba(14, 16, 14, 0.92)",
      "text-halo-width": 1.6,
      "text-opacity": [
        "interpolate",
        ["linear"],
        ["zoom"],
        RECONSTRUCTION_LABEL_MIN_ZOOM,
        0,
        15.5,
        0.88,
        17,
        0.98,
      ],
    },
    filter: [
      "all",
      ["==", ["get", "isActiveInYear"], true],
      ["==", ["get", "isResearched"], true],
    ],
  });

  // City-scale contemporary fabric (illustrative) — same stone family, denser place.
  if (map.getSource("openmaptiles") && !map.getLayer("ge-city-buildings-extrusion")) {
    map.addLayer(
      {
        id: "ge-city-buildings-extrusion",
        type: "fill-extrusion",
        source: "openmaptiles",
        "source-layer": "building",
        minzoom: 12.5,
        layout: { visibility: "none" },
        paint: {
          "fill-extrusion-color": [
            "interpolate",
            ["linear"],
            ["zoom"],
            13,
            "#a8a49a",
            16.5,
            "#c4bfb4",
            18,
            "#d2cdc4",
          ],
          // Always give fabric a readable height — OFM tiles often omit render_height.
          "fill-extrusion-height": [
            "max",
            ["coalesce", ["get", "render_height"], 0],
            8,
          ],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            12.8,
            0.55,
            14.2,
            0.72,
            16,
            0.84,
            18,
            0.92,
          ],
          "fill-extrusion-vertical-gradient": true,
        },
      },
      STRUCTURE_EXTRUSION_ANCHOR_ID,
    );
  }

  // Mode V — Urban Change polygons
  map.addSource("ge-change-src", { type: "geojson", data: EMPTY_FC });
  map.addLayer({
    id: "ge-change-fill",
    type: "fill",
    source: "ge-change-src",
    layout: { visibility: "none" },
    filter: [
      "in",
      ["get", "classification"],
      ["literal", ["constructed", "persisting", "expanded", "reduced", "use_changed"]],
    ],
    paint: {
      "fill-color": [
        "match",
        ["get", "classification"],
        "constructed",
        "#7d9c91",
        "persisting",
        "#8c958b",
        "expanded",
        "#c8a46e",
        "reduced",
        "#c8a46e",
        "use_changed",
        "#c8a46e",
        "#5f747f",
      ],
      "fill-opacity": 0.45,
    },
  });
  map.addLayer({
    id: "ge-change-demolished-hatch",
    type: "fill",
    source: "ge-change-src",
    layout: { visibility: "none" },
    filter: ["==", ["get", "classification"], "demolished"],
    paint: {
      "fill-pattern": "ge-hatch-vanished",
      "fill-opacity": 0.85,
    },
  });
  map.addLayer({
    id: "ge-change-unobserved-hatch",
    type: "fill",
    source: "ge-change-src",
    layout: { visibility: "none" },
    filter: ["==", ["get", "classification"], "unobserved"],
    paint: {
      "fill-pattern": "ge-hatch-unobserved",
      "fill-opacity": 0.78,
    },
  });
  map.addLayer({
    id: "ge-change-outline",
    type: "line",
    source: "ge-change-src",
    layout: { visibility: "none" },
    paint: {
      "line-color": [
        "match",
        ["get", "classification"],
        "constructed",
        "#7d9c91",
        "demolished",
        "#c16c52",
        "persisting",
        "#9ca49a",
        "expanded",
        "#c8a46e",
        "reduced",
        "#c8a46e",
        "use_changed",
        "#c8a46e",
        "#6f7c7e",
      ],
      "line-width": 1.8,
    },
  });

  // Researched landmark interactive center pins (ensures crisp clickability on archival sheets)
  map.addSource("ge-landmark-pins-src", { type: "geojson", data: EMPTY_FC });
  map.addLayer({
    id: "ge-landmark-pins",
    type: "circle",
    source: "ge-landmark-pins-src",
    paint: {
      "circle-radius": [
        "case",
        ["boolean", ["get", "isSelected"], false],
        6.5,
        4.2,
      ],
      "circle-color": [
        "match",
        ["get", "status"],
        "vanished",
        "#c16c52",
        "surviving",
        "#7d9c91",
        "altered",
        "#c8a46e",
        "#5f747f",
      ],
      "circle-stroke-color": [
        "case",
        ["boolean", ["get", "isSelected"], false],
        "#e4d9bf",
        "#111512",
      ],
      "circle-stroke-width": [
        "case",
        ["boolean", ["get", "isSelected"], false],
        2.2,
        1.3,
      ],
      "circle-opacity": 0.92,
    },
  });

  // Archival photograph directional cones & camera pins
  map.addSource("ge-photo-cones-src", { type: "geojson", data: EMPTY_FC });
  map.addLayer({
    id: "ge-photo-cones-fill",
    type: "fill",
    source: "ge-photo-cones-src",
    paint: {
      "fill-color": "rgba(200, 164, 110, 0.22)",
    },
  });
  map.addLayer({
    id: "ge-photo-cones-line",
    type: "line",
    source: "ge-photo-cones-src",
    paint: {
      "line-color": "rgba(200, 164, 110, 0.58)",
      "line-width": 1,
    },
  });

  map.addSource("ge-photo-points-src", { type: "geojson", data: EMPTY_FC });
  map.addLayer({
    id: "ge-photo-points",
    type: "circle",
    source: "ge-photo-points-src",
    paint: {
      "circle-radius": 5.5,
      "circle-color": "#111512",
      "circle-stroke-color": "#c8a46e",
      "circle-stroke-width": 2,
    },
  });

  // Spatial X-Ray crosshair & uncertainty circle
  map.addSource("ge-xray-circle-src", { type: "geojson", data: EMPTY_FC });
  map.addLayer({
    id: "ge-xray-circle-fill",
    type: "fill",
    source: "ge-xray-circle-src",
    paint: {
      "fill-color": "rgba(200, 164, 110, 0.14)",
    },
  });
  map.addLayer({
    id: "ge-xray-circle-line",
    type: "line",
    source: "ge-xray-circle-src",
    paint: {
      "line-color": "#c8a46e",
      "line-width": 1.6,
      "line-dasharray": [4, 3],
    },
  });

  map.addSource("ge-xray-crosshair-src", { type: "geojson", data: EMPTY_FC });
  map.addLayer({
    id: "ge-xray-crosshair-line",
    type: "line",
    source: "ge-xray-crosshair-src",
    filter: ["==", ["geometry-type"], "LineString"],
    paint: {
      "line-color": "#e4d9bf",
      "line-width": 1.2,
    },
  });
  map.addLayer({
    id: "ge-xray-center-point",
    type: "circle",
    source: "ge-xray-crosshair-src",
    filter: ["==", ["geometry-type"], "Point"],
    paint: {
      "circle-radius": 4,
      "circle-color": "#c8a46e",
      "circle-stroke-color": "#111512",
      "circle-stroke-width": 1.5,
    },
  });
}

function setLayerVisibility(map: maplibregl.Map, layerId: string, visible: boolean): void {
  if (!map.getLayer(layerId)) return;
  map.setLayoutProperty(layerId, "visibility", visible ? "visible" : "none");
}

function setGeoJSONSourceData(
  map: maplibregl.Map,
  sourceId: string,
  data: FeatureCollection,
): void {
  const source = map.getSource(sourceId) as GeoJSONSource | undefined;
  if (source) {
    source.setData(data);
  }
}

export function GhostMapPane({
  paneId,
  dataset,
  mode,
  year,
  comparisonYear,
  activeSheetIds,
  sheetsInitialized = true,
  historicalOpacity,
  showSheetBoundaries,
  showCoverageMask,
  showGhostFootprints,
  showPhotographs,
  showInfrastructure,
  showResearchGaps,
  includeOnlineTiles,
  changeThemeFilters = [],
  selectedPlaceId,
  selectedStructureId,
  highlightedEntityIds,
  xrayModeActive,
  xrayPoint,
  xrayRadiusMeters,
  cameraTarget,
  isPrimary = true,
  showControls = true,
  initialCenter = DEFAULT_CENTER,
  initialZoom = DEFAULT_ZOOM,
  initialBearing,
  initialPitch,
  onMapReady,
  onMapDestroy,
  onViewportChange,
  onSelectStructure,
  onSelectPhoto,
  onTriggerXRay,
  onBoundsChange,
  onCursorMove,
  onHoverChange,
}: GhostMapPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [styleReadyVersion, setStyleReadyVersion] = useState(0);
  const mountedSheetIdsRef = useRef<Set<string>>(new Set());
  // null until first mode effect runs — deep-link into reconstruction must still frame downtown.
  const prevModeRef = useRef<ExplorerMode | null>(null);
  const lastAppliedCameraNonceRef = useRef<number>(0);
  const calloutMarkerRef = useRef<maplibregl.Marker | null>(null);

  // Refs for fresh callbacks inside MapLibre DOM event handlers
  const interactionRef = useRef({
    xrayModeActive,
    onSelectStructure,
    onSelectPhoto,
    onTriggerXRay,
    onBoundsChange,
    onCursorMove,
    onHoverChange,
    onViewportChange,
  });
  interactionRef.current = {
    xrayModeActive,
    onSelectStructure,
    onSelectPhoto,
    onTriggerXRay,
    onBoundsChange,
    onCursorMove,
    onHoverChange,
    onViewportChange,
  };

  // Precompute memoized GeoJSON layers cleanly
  const epochBundle = useMemo(() => {
    if (!dataset) return null;
    return getActiveEpochSheets(dataset, year, activeSheetIds, sheetsInitialized);
  }, [dataset, year, activeSheetIds, sheetsInitialized]);

  const contemporaryGeoJSON = useMemo(
    () => (dataset ? buildContemporaryContextGeoJSON(dataset) : EMPTY_FC),
    [dataset],
  );

  const structuresGeoJSON = useMemo(
    () =>
      dataset
        ? buildStructuresGeoJSON(
            dataset,
            year,
            selectedStructureId,
            selectedPlaceId,
            highlightedEntityIds,
          )
        : EMPTY_FC,
    [dataset, year, selectedStructureId, selectedPlaceId, highlightedEntityIds],
  );

  const pinsGeoJSON = useMemo(
    () =>
      dataset
        ? buildResearchedPinsGeoJSON(dataset, selectedStructureId, selectedPlaceId)
        : EMPTY_FC,
    [dataset, selectedStructureId, selectedPlaceId],
  );

  const changeBundle = useMemo(() => {
    if (!dataset || mode !== "change") return null;
    const bundle = buildUrbanChangeGeoJSON(dataset, year, comparisonYear);
    if (changeThemeFilters.length === 0) return bundle;
    return {
      ...bundle,
      geojson: {
        type: "FeatureCollection" as const,
        features: bundle.geojson.features.filter((feature) =>
          featureMatchesThemeFilters(
            String(feature.properties?.classification ?? ""),
            changeThemeFilters,
          ),
        ),
      },
    };
  }, [dataset, mode, year, comparisonYear, changeThemeFilters]);

  const infrastructureGeoJSON = useMemo(
    () => (dataset ? buildInfrastructureGeoJSON(dataset) : EMPTY_FC),
    [dataset],
  );

  const photosBundle = useMemo(
    () =>
      dataset
        ? buildPhotoMarkersAndConesGeoJSON(dataset)
        : { points: EMPTY_FC, cones: EMPTY_FC, locatedPhotos: [] },
    [dataset],
  );

  const sheetBoundariesGeoJSON = useMemo(
    () => (epochBundle ? buildSheetBoundariesGeoJSON(epochBundle.epochSheets) : EMPTY_FC),
    [epochBundle],
  );

  const coverageMaskGeoJSON = useMemo(() => {
    if (!dataset || !epochBundle) return EMPTY_FC;
    const epochIds: string[] = [];
    if (mode === "change" && changeBundle) {
      if (changeBundle.report.fromEpochId) epochIds.push(changeBundle.report.fromEpochId);
      if (changeBundle.report.toEpochId) epochIds.push(changeBundle.report.toEpochId);
    } else if (epochBundle.resolution.matchedEpoch) {
      epochIds.push(epochBundle.resolution.matchedEpoch.id);
    }
    return buildCoverageMaskGeoJSON(dataset, epochIds);
  }, [dataset, epochBundle, mode, changeBundle]);

  const researchGapGeoJSON = useMemo(() => {
    if (!dataset || !epochBundle) return EMPTY_FC;
    return buildResearchGapMaskGeoJSON(dataset, epochBundle.resolution.matchedEpoch?.id ?? null);
  }, [dataset, epochBundle]);

  const xrayGeoJSON = useMemo(
    () => buildXRayOverlayGeoJSON(xrayPoint, xrayRadiusMeters),
    [xrayPoint, xrayRadiusMeters],
  );

  // Initialize MapLibre GL JS instance
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const mountedSheetIds = mountedSheetIdsRef.current;

    const reconBoot = mode === "reconstruction";
    const bootPitch =
      initialPitch ?? (reconBoot ? RECONSTRUCTION_PITCH : 0);
    const bootBearing =
      initialBearing ?? (reconBoot ? RECONSTRUCTION_BEARING : 0);
    const bootCenter = reconBoot ? RECONSTRUCTION_FRAME_CENTER : initialCenter;
    const bootZoom = reconBoot
      ? Math.max(initialZoom, RECONSTRUCTION_FRAME_ZOOM)
      : initialZoom;

    const bootStyle: string | StyleSpecification = includeOnlineTiles
      ? OPENFREEMAP_DARK_STYLE_URL
      : createOfflineDraftingBasemapStyle();

    const map = new maplibregl.Map({
      container,
      style: bootStyle,
      center: bootCenter,
      zoom: bootZoom,
      minZoom: 10.2,
      maxZoom: 19.5,
      maxPitch: reconBoot ? RECONSTRUCTION_MAX_PITCH : 65,
      minPitch: reconBoot ? RECONSTRUCTION_MIN_PITCH : 0,
      pitch: bootPitch,
      bearing: bootBearing,
      attributionControl: false,
      dragRotate: true,
      pitchWithRotate: true,
    });

    mapRef.current = map;
    const streetMarkers: maplibregl.Marker[] = [];
    let fellBackOffline = false;

    // Attribution must remain visible on every pane that draws online tiles (licensing).
    map.addControl(
      new maplibregl.AttributionControl({
        compact: false,
        customAttribution:
          'Ghost Earth Dallas · UT GeoData · SMU Libraries · <a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank" rel="noopener noreferrer">USGS</a> · <a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
      }),
      "bottom-right",
    );
    if (showControls) {
      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    }

    const installUsgsImageryUnderlay = () => {
      if (!includeOnlineTiles || map.getSource("ge-usgs-imagery")) return;
      map.addSource("ge-usgs-imagery", {
        type: "raster",
        tiles: [
          "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}",
        ],
        tileSize: 256,
        attribution:
          "USDA, USGS The National Map: Orthoimagery. Data refreshed June, 2024.v1.2",
        maxzoom: 16,
      });
      const style = map.getStyle();
      const beforeId = style?.layers?.find(
        (layer) => layer.type !== "background" && layer.id !== "background",
      )?.id;
      map.addLayer(
        {
          id: "ge-usgs-imagery-layer",
          type: "raster",
          source: "ge-usgs-imagery",
          paint: {
            "raster-opacity": 0.82,
            "raster-saturation": -0.1,
            "raster-contrast": 0.04,
          },
        },
        beforeId,
      );
    };

    const setupAfterStyleLoad = () => {
      installUsgsImageryUnderlay();
      registerArchivalHatchPatterns(map);
      installOverlayLayers(map);
      mountedSheetIds.clear();
      setStyleReadyVersion((v) => v + 1);
    };

    map.on("load", () => {
      setupAfterStyleLoad();

      // Downtown etched labels remain useful when OpenFreeMap labels thin out.
      if (isPrimary && !includeOnlineTiles) {
        for (const corridor of DALLAS_STREET_CORRIDORS) {
          const wrapper = document.createElement("div");
          wrapper.style.pointerEvents = "none";
          const labelSpan = document.createElement("span");
          labelSpan.textContent = corridor.name;
          labelSpan.style.display = "inline-block";
          labelSpan.style.fontFamily = "var(--font-mono)";
          labelSpan.style.fontSize = corridor.tier === "arterial" ? "9px" : "8px";
          labelSpan.style.letterSpacing = "0.18em";
          labelSpan.style.color =
            corridor.tier === "water"
              ? "rgba(125, 156, 145, 0.56)"
              : "rgba(228, 217, 191, 0.44)";
          labelSpan.style.textShadow = "0 1px 3px rgba(11, 14, 12, 0.96)";
          labelSpan.style.whiteSpace = "nowrap";
          if (corridor.rotationDeg) {
            labelSpan.style.transform = `rotate(${corridor.rotationDeg}deg)`;
          }
          wrapper.appendChild(labelSpan);
          const marker = new maplibregl.Marker({ element: wrapper, anchor: "center" })
            .setLngLat(corridor.labelAt)
            .addTo(map);
          streetMarkers.push(marker);
        }
      }

      const emitBounds = () => {
        const b = map.getBounds();
        interactionRef.current.onBoundsChange?.([
          b.getWest(),
          b.getSouth(),
          b.getEast(),
          b.getNorth(),
        ]);
      };
      emitBounds();
      onMapReady?.(map);
    });

    map.on("error", (event) => {
      // If the OpenFreeMap style URL fails entirely, fall back once to local drafting.
      const err = event?.error as { status?: number; message?: string } | undefined;
      const msg = `${err?.message ?? ""} ${String(event?.error ?? "")}`.toLowerCase();
      if (
        includeOnlineTiles &&
        !fellBackOffline &&
        (msg.includes("openfreemap") || msg.includes("failed to fetch") || err?.status === 0)
      ) {
        fellBackOffline = true;
        map.once("style.load", () => {
          setupAfterStyleLoad();
        });
        map.setStyle(createOfflineDraftingBasemapStyle() as StyleSpecification);
      }
    });

    map.on("moveend", () => {
      const b = map.getBounds();
      const c = map.getCenter();
      const zoom = map.getZoom();
      interactionRef.current.onBoundsChange?.([
        b.getWest(),
        b.getSouth(),
        b.getEast(),
        b.getNorth(),
      ]);
      if (isPrimary) {
        interactionRef.current.onViewportChange?.({
          center: [c.lng, c.lat],
          zoom,
          bearing: map.getBearing(),
          pitch: map.getPitch(),
        });
      }
      for (const marker of streetMarkers) {
        marker.getElement().style.opacity = zoom >= 14.3 ? "1" : "0";
      }
    });

    map.on("click", (e: MapMouseEvent) => {
      const handlers = interactionRef.current;
      if (handlers.xrayModeActive) {
        handlers.onTriggerXRay?.([e.lngLat.lng, e.lngLat.lat]);
        return;
      }

      const availableLayers = INTERACTIVE_LAYER_IDS.filter(
        (id) => map.getLayer(id) && map.getLayoutProperty(id, "visibility") !== "none",
      );
      if (availableLayers.length === 0) return;

      const hits = map.queryRenderedFeatures(e.point, { layers: availableLayers });
      if (hits.length === 0) return;

      // Priority 1: Archival Photograph pin
      const photoHit = hits.find((f) => f.layer.id === "ge-photo-points");
      if (photoHit && typeof photoHit.properties?.id === "string") {
        handlers.onSelectPhoto?.(photoHit.properties.id);
        return;
      }

      // Priority 2: Urban change or structure polygon / pin
      const structHit = hits.find((f) => f.layer.id !== "ge-infrastructure-line");
      if (structHit) {
        const sid =
          typeof structHit.properties?.structureId === "string"
            ? structHit.properties.structureId
            : typeof structHit.properties?.id === "string"
              ? structHit.properties.id
              : null;
        if (sid) {
          handlers.onSelectStructure?.(sid);
        }
      }
    });

    let rafPending = false;
    map.on("mousemove", (e: MapMouseEvent) => {
      const handlers = interactionRef.current;
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(() => {
        rafPending = false;
        handlers.onCursorMove?.([e.lngLat.lng, e.lngLat.lat]);

        if (handlers.xrayModeActive) {
          handlers.onHoverChange?.(null);
          return;
        }

        const availableLayers = INTERACTIVE_LAYER_IDS.filter(
          (id) => map.getLayer(id) && map.getLayoutProperty(id, "visibility") !== "none",
        );
        if (availableLayers.length === 0) {
          handlers.onHoverChange?.(null);
          return;
        }

        const hits = map.queryRenderedFeatures(e.point, { layers: availableLayers });
        const canvas = map.getCanvas();
        if (hits.length === 0) {
          canvas.style.cursor = "";
          handlers.onHoverChange?.(null);
          return;
        }

        canvas.style.cursor = "pointer";
        const top = hits[0]!;
        const props = top.properties ?? {};
        const rect = container.getBoundingClientRect();
        const screenX = rect.left + e.point.x;
        const screenY = rect.top + e.point.y;

        if (top.layer.id === "ge-photo-points") {
          handlers.onHoverChange?.({
            x: screenX,
            y: screenY,
            kicker: `ARCHIVAL PHOTO · ${String(props.dateLabel ?? "")}`,
            title: String(props.title ?? "Archival Photograph"),
            detail: String(props.institution ?? ""),
            accentColor: "var(--accent-evidence)",
          });
          return;
        }

        if (top.layer.id === "ge-infrastructure-line") {
          handlers.onHoverChange?.({
            x: screenX,
            y: screenY,
            kicker: `${String(props.infrastructureType ?? "INFRASTRUCTURE").replace(/_/g, " ").toUpperCase()} · ${String(props.status ?? "")}`,
            title: String(props.name ?? "Historical Infrastructure"),
            detail: String(props.dateLabel || props.summary || ""),
            accentColor: statusAccentColor(String(props.status ?? "")),
          });
          return;
        }

        if (top.layer.id.startsWith("ge-change-")) {
          const cls = String(props.classification ?? "unobserved");
          handlers.onHoverChange?.({
            x: screenX,
            y: screenY,
            kicker: `URBAN CHANGE · ${cls.replace(/_/g, " ").toUpperCase()}`,
            title: String(props.name ?? "Structure"),
            detail: String(props.explanation ?? ""),
            accentColor: statusAccentColor(cls),
          });
          return;
        }

        const status = String(props.status ?? "unresolved");
        const interval = String(props.intervalLabel ?? "");
        const stories =
          typeof props.stories === "number" && props.stories > 0 ? `${props.stories} stories` : "";
        const heightMeters =
          typeof props.estimatedHeightMeters === "number" && props.estimatedHeightMeters > 0
            ? `~${props.estimatedHeightMeters}m`
            : "";
        const heightClass = String(props.heightClass ?? props.geometryClass ?? "");
        const detailParts = [
          interval,
          stories,
          heightMeters,
          heightClass ? `height: ${heightClass}` : "",
          String(props.primaryUseCategory ?? "").replace(/_/g, " "),
        ].filter(Boolean);

        handlers.onHoverChange?.({
          x: screenX,
          y: screenY,
          kicker:
            STRUCTURE_EXTRUSION_LAYERS.some((layer) => layer.id === top.layer.id)
              ? `3D · ${status.toUpperCase()} · ${(heightClass || "schematic").toUpperCase()}`
              : `STRUCTURE · ${status.toUpperCase()}`,
          title: String(props.name ?? "Historical Structure"),
          detail: detailParts.join(" · "),
          accentColor: statusAccentColor(status),
        });
      });
    });

    map.on("mouseout", () => {
      interactionRef.current.onCursorMove?.(null);
      interactionRef.current.onHoverChange?.(null);
    });

    return () => {
      for (const m of streetMarkers) m.remove();
      calloutMarkerRef.current?.remove();
      calloutMarkerRef.current = null;
      onMapDestroy?.();
      map.remove();
      mapRef.current = null;
      mountedSheetIds.clear();
    };
    // Rebuild map cleanly only if pane identity or online tile mode changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paneId, includeOnlineTiles]);

  // Synchronize dynamic georeferenced historical map sheets
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleReadyVersion === 0) return;

    const desiredSheets = epochBundle?.enabledSheets ?? [];
    const desiredIds = new Set(desiredSheets.map((s) => s.sheet.id));
    const rasterOpacity = effectiveRasterOpacity(mode, historicalOpacity);

    // Remove obsolete sheets
    for (const mountedId of Array.from(mountedSheetIdsRef.current)) {
      if (!desiredIds.has(mountedId)) {
        const layerId = `ge-sheet-layer-${mountedId}`;
        const sourceId = `ge-sheet-src-${mountedId}`;
        if (map.getLayer(layerId)) map.removeLayer(layerId);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
        mountedSheetIdsRef.current.delete(mountedId);
      }
    }

    // Add or update active sheets right beneath ge-vector-anchor
    for (const spec of desiredSheets) {
      const sheetId = spec.sheet.id;
      const layerId = `ge-sheet-layer-${sheetId}`;
      const sourceId = `ge-sheet-src-${sheetId}`;

      if (!map.getSource(sourceId)) {
        map.addSource(sourceId, {
          type: "image",
          url: spec.sheet.imageUrl,
          coordinates: spec.coordinates,
        });
      }
      if (!map.getLayer(layerId)) {
        const anchorId = map.getLayer("ge-vector-anchor") ? "ge-vector-anchor" : undefined;
        map.addLayer(
          {
            id: layerId,
            type: "raster",
            source: sourceId,
            paint: {
              "raster-opacity": rasterOpacity,
              "raster-fade-duration": 180,
              "raster-resampling": "linear",
            },
          },
          anchorId,
        );
      } else {
        map.setPaintProperty(layerId, "raster-opacity", rasterOpacity);
      }
      mountedSheetIdsRef.current.add(sheetId);
    }
  }, [epochBundle, mode, historicalOpacity, styleReadyVersion]);

  // Synchronize all GeoJSON sources and layer visibilities
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleReadyVersion === 0) return;

    setGeoJSONSourceData(map, "ge-contemporary-src", contemporaryGeoJSON);
    setGeoJSONSourceData(map, "ge-structures-src", structuresGeoJSON);
    setGeoJSONSourceData(map, "ge-landmark-pins-src", pinsGeoJSON);
    setGeoJSONSourceData(map, "ge-change-src", changeBundle?.geojson ?? EMPTY_FC);
    setGeoJSONSourceData(map, "ge-infrastructure-src", infrastructureGeoJSON);
    setGeoJSONSourceData(map, "ge-photo-points-src", photosBundle.points);
    setGeoJSONSourceData(map, "ge-photo-cones-src", photosBundle.cones);
    setGeoJSONSourceData(map, "ge-sheet-boundaries-src", sheetBoundariesGeoJSON);
    setGeoJSONSourceData(map, "ge-coverage-mask-src", coverageMaskGeoJSON);
    setGeoJSONSourceData(map, "ge-research-gaps-src", researchGapGeoJSON);
    setGeoJSONSourceData(map, "ge-xray-circle-src", xrayGeoJSON.circle);
    setGeoJSONSourceData(map, "ge-xray-crosshair-src", xrayGeoJSON.crosshair);

    const isChange = mode === "change";
    const isRecon = mode === "reconstruction";
    const isGhost = mode === "ghost";
    const epochs = dataset?.epochs ?? [];
    const baselineYear = resolveBaselineYear(epochs);
    const visibility = resolveReconstructionVisibility({
      mode,
      year,
      baselineYear,
      showGhostFootprints,
    });
    const show2DFootprints = visibility.showStructureOutlines;
    // Reconstruction is massing, not a footprint diagram — hide 2D outlines / status strokes.
    setLayerVisibility(map, "ge-research-gaps-fill", showResearchGaps && !isRecon);
    setLayerVisibility(map, "ge-coverage-mask-fill", (showCoverageMask || isChange) && !isRecon);
    setLayerVisibility(map, "ge-coverage-mask-line", (showCoverageMask || isChange) && !isRecon);
    setLayerVisibility(map, "ge-sheet-boundaries-line", showSheetBoundaries && !isRecon);
    setLayerVisibility(map, "ge-infrastructure-poly", showInfrastructure && !isRecon);
    setLayerVisibility(map, "ge-infrastructure-line", showInfrastructure && !isRecon);

    // Flat contemporary context competes with pitched massing — keep it off in 3D.
    setLayerVisibility(map, "ge-contemporary-fill", visibility.showContemporaryContext);
    setLayerVisibility(map, "ge-contemporary-line", visibility.showContemporaryContext);

    setLayerVisibility(map, "ge-structures-fill", show2DFootprints);
    setLayerVisibility(map, "ge-structures-vanished-hatch", show2DFootprints);
    setLayerVisibility(map, "ge-structures-altered-hatch", show2DFootprints);
    setLayerVisibility(map, "ge-structures-outline", show2DFootprints);
    setLayerVisibility(map, "ge-structures-unresolved-dash", show2DFootprints);
    setLayerVisibility(map, "ge-landmark-pins", show2DFootprints);

    if (show2DFootprints) {
      // Restore baseline outline filter/paint when leaving Reconstruction.
      map.setFilter("ge-structures-outline", ["!=", ["get", "status"], "unresolved"]);
      map.setPaintProperty("ge-structures-outline", "line-opacity", [
        "case",
        ["boolean", ["get", "isSelected"], false],
        1,
        ["boolean", ["get", "isHighlighted"], false],
        0.95,
        ["boolean", ["get", "isResearched"], false],
        0.9,
        0.35,
      ]);
      map.setPaintProperty("ge-structures-outline", "line-width", [
        "case",
        ["boolean", ["get", "isSelected"], false],
        3.2,
        ["boolean", ["get", "isHighlighted"], false],
        2.6,
        ["boolean", ["get", "isResearched"], false],
        1.8,
        0.9,
      ]);
      map.setPaintProperty(
        "ge-structures-vanished-hatch",
        "fill-opacity",
        isGhost
          ? ["case", ["boolean", ["get", "isActiveInYear"], false], 0.88, 0.64]
          : ["case", ["boolean", ["get", "isActiveInYear"], false], 0.44, 0.2],
      );
      map.setPaintProperty(
        "ge-structures-altered-hatch",
        "fill-opacity",
        isGhost ? 0.72 : 0.34,
      );
      map.setPaintProperty(
        "ge-structures-fill",
        "fill-opacity",
        isGhost
          ? ["case", ["boolean", ["get", "isResearched"], false], 0.42, 0.14]
          : ["case", ["boolean", ["get", "isResearched"], false], 0.24, 0.08],
      );
    }

    for (const layer of STRUCTURE_EXTRUSION_LAYERS) {
      setLayerVisibility(map, layer.id, visibility.showExtrusions);
    }
    if (map.getLayer("ge-structures-3d-labels")) {
      setLayerVisibility(map, "ge-structures-3d-labels", visibility.showExtrusions);
      if (visibility.showExtrusions) {
        map.setFilter("ge-structures-3d-labels", [
          "all",
          ["==", ["get", "isActiveInYear"], true],
          ["==", ["get", "isResearched"], true],
        ]);
      }
    }

    // Citywide OSM fabric (illustrative) only for the contemporary baseline year —
    // never under a historical aerial, where modern massing would be a lie.
    const showCityFabric = visibility.showCityFabric;
    // Late-attach if style load raced before openmaptiles was ready.
    if (
      showCityFabric &&
      map.getSource("openmaptiles") &&
      !map.getLayer("ge-city-buildings-extrusion")
    ) {
      const beforeId = map.getLayer(STRUCTURE_EXTRUSION_ANCHOR_ID)
        ? STRUCTURE_EXTRUSION_ANCHOR_ID
        : undefined;
      map.addLayer(
        {
          id: "ge-city-buildings-extrusion",
          type: "fill-extrusion",
          source: "openmaptiles",
          "source-layer": "building",
          minzoom: 12.5,
          layout: { visibility: "visible" },
          paint: {
            "fill-extrusion-color": "#c4bfb4",
            "fill-extrusion-height": [
              "max",
              ["coalesce", ["get", "render_height"], 0],
              8,
            ],
            "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
            "fill-extrusion-opacity": 0.82,
            "fill-extrusion-vertical-gradient": true,
          },
        },
        beforeId,
      );
    }
    if (map.getLayer("ge-city-buildings-extrusion")) {
      setLayerVisibility(map, "ge-city-buildings-extrusion", showCityFabric);
    }
    // Never fall back to OFM's flat building fill in reconstruction (historical or present).
    if (map.getLayer("building")) {
      setLayerVisibility(map, "building", visibility.showOfmBuildingFill);
    }
    if (isRecon) {
      applyReconstructionCameraLimits(map);
    } else {
      clearReconstructionCameraLimits(map);
    }
    // Quiet OFM place/road labels in 3D so massing and ground stay readable.
    for (const layer of map.getStyle()?.layers ?? []) {
      if (!layer.id || layer.id.startsWith("ge-") || layer.type !== "symbol") continue;
      try {
        map.setLayoutProperty(
          layer.id,
          "visibility",
          isRecon ? "none" : "visible",
        );
      } catch {
        // ignore non-toggleable label layers
      }
    }

    // Dim modern ortho under archival ground so highways do not dominate the 3D place.
    if (map.getLayer("ge-usgs-imagery-layer")) {
      map.setPaintProperty(
        "ge-usgs-imagery-layer",
        "raster-opacity",
        isRecon ? (showCityFabric ? 0.5 : 0.18) : 0.82,
      );
    }
    // Soften OFM road casings in reconstruction without permanently rewriting the style.
    const roadOpacityStore = ((map as unknown as { __geRoadOpacity?: Map<string, unknown> })
      .__geRoadOpacity ??= new Map<string, unknown>());
    const styleLayers = map.getStyle()?.layers ?? [];
    for (const layer of styleLayers) {
      if (!layer.id || layer.id.startsWith("ge-")) continue;
      if (layer.type !== "line") continue;
      const idLower = layer.id.toLowerCase();
      const isRoadish =
        idLower.includes("road") ||
        idLower.includes("highway") ||
        idLower.includes("bridge") ||
        idLower.includes("tunnel");
      if (!isRoadish) continue;
      try {
        if (!roadOpacityStore.has(layer.id)) {
          roadOpacityStore.set(layer.id, map.getPaintProperty(layer.id, "line-opacity"));
        }
        const original = roadOpacityStore.get(layer.id);
        map.setPaintProperty(
          layer.id,
          "line-opacity",
          isRecon
            ? 0.2
            : original === undefined || original === null
              ? 1
              : original,
        );
      } catch {
        // OFM layer paint varies; skip layers that reject opacity overrides.
      }
    }

    setLayerVisibility(map, "ge-change-fill", isChange);
    setLayerVisibility(map, "ge-change-demolished-hatch", isChange);
    setLayerVisibility(map, "ge-change-unobserved-hatch", isChange);
    setLayerVisibility(map, "ge-change-outline", isChange);

    // Photos compete with extruded massing; keep them off in Reconstruction.
    const showPhotosInMode = showPhotographs && !isRecon;
    setLayerVisibility(map, "ge-photo-cones-fill", showPhotosInMode);
    setLayerVisibility(map, "ge-photo-cones-line", showPhotosInMode);
    setLayerVisibility(map, "ge-photo-points", showPhotosInMode);
  }, [
    styleReadyVersion,
    mode,
    year,
    dataset,
    contemporaryGeoJSON,
    structuresGeoJSON,
    pinsGeoJSON,
    changeBundle,
    infrastructureGeoJSON,
    photosBundle,
    sheetBoundariesGeoJSON,
    coverageMaskGeoJSON,
    researchGapGeoJSON,
    xrayGeoJSON,
    showSheetBoundaries,
    showCoverageMask,
    showGhostFootprints,
    showPhotographs,
    showInfrastructure,
    showResearchGaps,
  ]);

  // Smoothly tilt camera for Mode IV (3D Reconstruction) and reset to 2D otherwise.
  // Also enforces pitch when deep-linking into reconstruction (prevMode === mode on first paint).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleReadyVersion === 0) return;

    const firstPaint = prevModeRef.current === null;
    const modeChanged = firstPaint || prevModeRef.current !== mode;
    const duration = prefersReducedMotion() ? 0 : 700;

    if (mode === "reconstruction") {
      applyReconstructionCameraLimits(map);
      const needsPitch = reconstructionCameraNeedsNudge(map.getPitch());
      const needsFrame =
        modeChanged ||
        needsPitch ||
        map.getZoom() < RECONSTRUCTION_MIN_ZOOM - 0.05;
      if (needsFrame) {
        // Frame downtown massing so the place reads continuous, not a high sparse overview.
        map.easeTo({
          center: modeChanged || firstPaint ? RECONSTRUCTION_FRAME_CENTER : map.getCenter(),
          pitch: RECONSTRUCTION_PITCH,
          bearing:
            modeChanged || firstPaint || Math.abs(map.getBearing()) < 4
              ? RECONSTRUCTION_BEARING
              : map.getBearing(),
          zoom: Math.max(
            map.getZoom(),
            modeChanged || firstPaint ? RECONSTRUCTION_FRAME_ZOOM : RECONSTRUCTION_MIN_ZOOM,
          ),
          duration: firstPaint ? 0 : duration,
          essential: true,
        });
      }
    } else if (modeChanged && prevModeRef.current === "reconstruction") {
      clearReconstructionCameraLimits(map);
      map.easeTo({ pitch: 0, bearing: 0, duration });
    }

    prevModeRef.current = mode;
  }, [mode, styleReadyVersion]);

  // Respond to programmatic flyTo targets from store (search, dossier, intro, deep-link)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !cameraTarget || styleReadyVersion === 0) return;
    if (cameraTarget.nonce === lastAppliedCameraNonceRef.current) return;
    lastAppliedCameraNonceRef.current = cameraTarget.nonce;

    const duration = prefersReducedMotion() ? 0 : 850;
    const isRecon = mode === "reconstruction";
    const targetPitch =
      cameraTarget.pitch ??
      (isRecon ? RECONSTRUCTION_PITCH : map.getPitch());
    const targetBearing =
      cameraTarget.bearing ??
      (isRecon && reconstructionCameraNeedsNudge(map.getPitch())
        ? RECONSTRUCTION_BEARING
        : map.getBearing());
    const targetZoom =
      cameraTarget.zoom ??
      Math.max(map.getZoom(), isRecon ? RECONSTRUCTION_MIN_ZOOM : 16.8);

    if (isRecon) {
      applyReconstructionCameraLimits(map);
    }

    map.flyTo({
      center: [cameraTarget.lon, cameraTarget.lat],
      zoom: targetZoom,
      pitch: Math.max(targetPitch, isRecon ? RECONSTRUCTION_MIN_PITCH : 0),
      bearing: targetBearing,
      duration,
      essential: true,
    });
  }, [cameraTarget, mode, styleReadyVersion]);

  // Area 2 — selected-structure callout (name · year). No distance figure.
  useEffect(() => {
    const map = mapRef.current;
    if (calloutMarkerRef.current) {
      calloutMarkerRef.current.remove();
      calloutMarkerRef.current = null;
    }
    if (!map || styleReadyVersion === 0 || !dataset) return;

    const structure =
      dataset.structures.find((s) => s.id === selectedStructureId) ?? null;
    const model = buildMapCalloutModel(structure, year);
    if (!model) return;

    const el = document.createElement("div");
    el.className = "ge-map-callout";
    el.setAttribute("data-testid", "map-structure-callout");
    el.setAttribute("role", "status");

    const nameEl = document.createElement("span");
    nameEl.className = "ge-map-callout__name";
    nameEl.textContent = model.name;

    const sepEl = document.createElement("span");
    sepEl.className = "ge-map-callout__sep";
    sepEl.setAttribute("aria-hidden", "true");
    sepEl.textContent = "·";

    const yearEl = document.createElement("span");
    yearEl.className = "ge-map-callout__year";
    yearEl.textContent = String(model.year);

    el.append(nameEl, sepEl, yearEl);

    calloutMarkerRef.current = new maplibregl.Marker({
      element: el,
      anchor: "bottom",
      offset: [0, -8],
    })
      .setLngLat([model.lon, model.lat])
      .addTo(map);

    return () => {
      calloutMarkerRef.current?.remove();
      calloutMarkerRef.current = null;
    };
  }, [dataset, selectedStructureId, year, styleReadyVersion]);

  return (
    <div
      ref={containerRef}
      data-testid={`map-pane-${paneId}`}
      className={xrayModeActive ? "ge-map-xray-cursor" : undefined}
      style={{ width: "100%", height: "100%" }}
    />
  );
}
