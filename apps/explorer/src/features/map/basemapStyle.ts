import type { Feature, FeatureCollection } from "geojson";
import type { StyleSpecification } from "maplibre-gl";
import type { LonLat } from "@ghost-earth/domain";

/**
 * Ghost Earth V2 basemap.
 *
 * Online (default): Esri World Imagery + dark transportation reference — no API key,
 * recognizable modern Dallas at every zoom. OpenFreeMap dark vector is available as an
 * alternate street canvas. CARTO public dark tiles are intentionally unused (they stamp
 * "API KEY REQUIRED" watermarks).
 *
 * Offline fallback: local downtown drafting corridors so sandboxed / offline sessions
 * never render an empty black error map.
 */

export const OPENFREEMAP_DARK_STYLE_URL = "https://tiles.openfreemap.org/styles/dark";

interface CorridorSpec {
  name: string;
  tier: "arterial" | "corridor" | "water";
  coordinates: LonLat[];
  labelAt: LonLat;
  rotationDeg?: number;
}

export const DALLAS_STREET_CORRIDORS: CorridorSpec[] = [
  {
    name: "ELM ST",
    tier: "arterial",
    coordinates: [
      [-96.8115, 32.7796],
      [-96.8075, 32.7797],
      [-96.8018, 32.7812],
      [-96.7962, 32.7825],
      [-96.7895, 32.784],
    ],
    labelAt: [-96.7995, 32.7819],
    rotationDeg: -14,
  },
  {
    name: "MAIN ST",
    tier: "arterial",
    coordinates: [
      [-96.8115, 32.7788],
      [-96.8075, 32.7788],
      [-96.8015, 32.7803],
      [-96.796, 32.7816],
      [-96.7892, 32.7831],
    ],
    labelAt: [-96.8022, 32.7802],
    rotationDeg: -14,
  },
  {
    name: "COMMERCE ST",
    tier: "arterial",
    coordinates: [
      [-96.8118, 32.7779],
      [-96.8075, 32.7779],
      [-96.8011, 32.7794],
      [-96.7956, 32.7807],
      [-96.7888, 32.7822],
    ],
    labelAt: [-96.7985, 32.78],
    rotationDeg: -14,
  },
  {
    name: "PACIFIC AVE",
    tier: "corridor",
    coordinates: [
      [-96.8072, 32.7809],
      [-96.8022, 32.7822],
      [-96.7965, 32.7835],
      [-96.79, 32.785],
    ],
    labelAt: [-96.7965, 32.7836],
    rotationDeg: -14,
  },
  {
    name: "ROSS AVE",
    tier: "corridor",
    coordinates: [
      [-96.8085, 32.7825],
      [-96.8035, 32.784],
      [-96.7978, 32.7858],
      [-96.7918, 32.7878],
    ],
    labelAt: [-96.8015, 32.7847],
    rotationDeg: -16,
  },
  {
    name: "JACKSON ST",
    tier: "corridor",
    coordinates: [
      [-96.8074, 32.777],
      [-96.8007, 32.7785],
      [-96.795, 32.7798],
      [-96.7895, 32.781],
    ],
    labelAt: [-96.8025, 32.7781],
    rotationDeg: -14,
  },
  {
    name: "YOUNG ST",
    tier: "corridor",
    coordinates: [
      [-96.8085, 32.7751],
      [-96.8, 32.7768],
      [-96.7942, 32.778],
      [-96.789, 32.7791],
    ],
    labelAt: [-96.7975, 32.7773],
    rotationDeg: -14,
  },
  {
    name: "HOUSTON ST",
    tier: "arterial",
    coordinates: [
      [-96.8074, 32.7745],
      [-96.8074, 32.7788],
      [-96.8074, 32.7835],
    ],
    labelAt: [-96.8074, 32.7816],
    rotationDeg: 90,
  },
  {
    name: "MARKET ST",
    tier: "corridor",
    coordinates: [
      [-96.8048, 32.775],
      [-96.8048, 32.7788],
      [-96.8048, 32.783],
    ],
    labelAt: [-96.8048, 32.7805],
    rotationDeg: 90,
  },
  {
    name: "LAMAR ST",
    tier: "arterial",
    coordinates: [
      [-96.8022, 32.7748],
      [-96.8022, 32.7788],
      [-96.8022, 32.7838],
    ],
    labelAt: [-96.8022, 32.7812],
    rotationDeg: 90,
  },
  {
    name: "AKARD ST",
    tier: "arterial",
    coordinates: [
      [-96.7978, 32.7752],
      [-96.7978, 32.7795],
      [-96.7978, 32.7845],
    ],
    labelAt: [-96.7978, 32.781],
    rotationDeg: 90,
  },
  {
    name: "ERVAY ST",
    tier: "arterial",
    coordinates: [
      [-96.7952, 32.7755],
      [-96.7952, 32.78],
      [-96.7952, 32.785],
    ],
    labelAt: [-96.7952, 32.7815],
    rotationDeg: 90,
  },
  {
    name: "HARWOOD ST",
    tier: "corridor",
    coordinates: [
      [-96.7925, 32.776],
      [-96.7925, 32.7805],
      [-96.7925, 32.7855],
    ],
    labelAt: [-96.7925, 32.782],
    rotationDeg: 90,
  },
  {
    name: "TRINITY RIVER",
    tier: "water",
    coordinates: [
      [-96.8145, 32.772],
      [-96.812, 32.7755],
      [-96.81, 32.779],
      [-96.809, 32.7835],
    ],
    labelAt: [-96.812, 32.777],
    rotationDeg: -55,
  },
];

function buildGraticuleGeoJSON(): FeatureCollection {
  const features: Feature[] = [];
  for (let lon = -96.9; lon <= -96.7; lon += 0.01) {
    features.push({
      type: "Feature",
      properties: { kind: "meridian" },
      geometry: {
        type: "LineString",
        coordinates: [
          [lon, 32.72],
          [lon, 32.9],
        ],
      },
    });
  }
  for (let lat = 32.72; lat <= 32.9; lat += 0.01) {
    features.push({
      type: "Feature",
      properties: { kind: "parallel" },
      geometry: {
        type: "LineString",
        coordinates: [
          [-96.9, lat],
          [-96.7, lat],
        ],
      },
    });
  }
  return { type: "FeatureCollection", features };
}

function buildStreetCorridorsGeoJSON(): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: DALLAS_STREET_CORRIDORS.map((corridor) => ({
      type: "Feature",
      properties: {
        name: corridor.name,
        tier: corridor.tier,
      },
      geometry: {
        type: "LineString",
        coordinates: corridor.coordinates,
      },
    })),
  };
}

function buildStudyExtentGeoJSON(): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { name: "Dallas historical coverage frame" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [-96.86, 32.74],
              [-96.76, 32.74],
              [-96.76, 32.86],
              [-96.86, 32.86],
              [-96.86, 32.74],
            ],
          ],
        },
      },
    ],
  };
}

/**
 * Online basemap is the default. Esri World Imagery without an ArcGIS subscription is a
 * STOP for production (see research/licensing/v2-basemap-licensing.md). USGS Imagery Only
 * + local corridors (or OpenFreeMap when loaded as a style URL) are the no-key path.
 */
export function shouldEnableOnlineTilesByDefault(): boolean {
  return true;
}

/**
 * Offline / sandbox drafting style. Always available; never depends on remote tiles.
 */
export function createOfflineDraftingBasemapStyle(): StyleSpecification {
  return {
    version: 8,
    name: "Ghost Earth Offline Drafting",
    sources: {
      "ge-graticule": { type: "geojson", data: buildGraticuleGeoJSON() },
      "ge-study-extent": { type: "geojson", data: buildStudyExtentGeoJSON() },
      "ge-dallas-streets": { type: "geojson", data: buildStreetCorridorsGeoJSON() },
    },
    layers: [
      {
        id: "ge-background",
        type: "background",
        paint: { "background-color": "#141a16" },
      },
      {
        id: "ge-graticule-lines",
        type: "line",
        source: "ge-graticule",
        paint: {
          "line-color": "rgba(232, 230, 219, 0.05)",
          "line-width": 1,
        },
      },
      {
        id: "ge-study-extent-fill",
        type: "fill",
        source: "ge-study-extent",
        paint: {
          "fill-color": "#1a221c",
          "fill-opacity": 0.55,
        },
      },
      {
        id: "ge-study-extent-outline",
        type: "line",
        source: "ge-study-extent",
        paint: {
          "line-color": "rgba(200, 164, 110, 0.28)",
          "line-width": 1,
          "line-dasharray": [4, 4],
        },
      },
      {
        id: "ge-dallas-water-corridor",
        type: "line",
        source: "ge-dallas-streets",
        filter: ["==", ["get", "tier"], "water"],
        paint: {
          "line-color": "rgba(95, 116, 127, 0.4)",
          "line-width": ["interpolate", ["linear"], ["zoom"], 12, 5, 16, 18],
        },
      },
      {
        id: "ge-dallas-streets-minor",
        type: "line",
        source: "ge-dallas-streets",
        filter: ["==", ["get", "tier"], "corridor"],
        paint: {
          "line-color": "rgba(232, 230, 219, 0.16)",
          "line-width": ["interpolate", ["linear"], ["zoom"], 13, 1, 16, 2.5, 18, 5],
        },
      },
      {
        id: "ge-dallas-streets-arterial",
        type: "line",
        source: "ge-dallas-streets",
        filter: ["==", ["get", "tier"], "arterial"],
        paint: {
          "line-color": "rgba(228, 217, 191, 0.28)",
          "line-width": ["interpolate", ["linear"], ["zoom"], 13, 1.5, 16, 3.6, 18, 7],
        },
      },
    ],
  };
}

/**
 * Online Earth canvas (no-key, production-safe):
 * USGS The National Map Imagery Only + local downtown street corridors for orientation.
 * Native ortho detail is published through ~zoom 16; deeper zooms are overzoom.
 * Attribution must stay visible via MapLibre AttributionControl (non-compact on desktop).
 */
export function createOnlineEarthBasemapStyle(): StyleSpecification {
  return {
    version: 8,
    name: "Ghost Earth Online USGS",
    sources: {
      "ge-usgs-imagery": {
        type: "raster",
        tiles: [
          "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}",
        ],
        tileSize: 256,
        attribution:
          'USDA, USGS The National Map: Orthoimagery. Data refreshed June, 2024.v1.2',
        maxzoom: 16,
      },
      "ge-graticule": { type: "geojson", data: buildGraticuleGeoJSON() },
      "ge-dallas-streets": { type: "geojson", data: buildStreetCorridorsGeoJSON() },
      "ge-wash": {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              properties: {},
              geometry: {
                type: "Polygon",
                coordinates: [
                  [
                    [-180, -85],
                    [180, -85],
                    [180, 85],
                    [-180, 85],
                    [-180, -85],
                  ],
                ],
              },
            },
          ],
        },
      },
    },
    layers: [
      {
        id: "ge-background",
        type: "background",
        paint: { "background-color": "#0c1010" },
      },
      {
        id: "ge-usgs-imagery-layer",
        type: "raster",
        source: "ge-usgs-imagery",
        paint: {
          "raster-opacity": 1,
          "raster-saturation": -0.12,
          "raster-contrast": 0.04,
          "raster-brightness-min": 0.02,
          "raster-brightness-max": 0.92,
        },
      },
      {
        id: "ge-imagery-archival-wash",
        type: "fill",
        source: "ge-wash",
        paint: {
          "fill-color": "#0c100e",
          "fill-opacity": 0.28,
        },
      },
      {
        id: "ge-graticule-lines",
        type: "line",
        source: "ge-graticule",
        paint: {
          "line-color": "rgba(232, 230, 219, 0.04)",
          "line-width": 1,
        },
      },
      {
        id: "ge-dallas-water-corridor",
        type: "line",
        source: "ge-dallas-streets",
        filter: ["==", ["get", "tier"], "water"],
        paint: {
          "line-color": "rgba(125, 156, 145, 0.45)",
          "line-width": ["interpolate", ["linear"], ["zoom"], 12, 4, 16, 14],
        },
      },
      {
        id: "ge-dallas-streets-minor",
        type: "line",
        source: "ge-dallas-streets",
        filter: ["==", ["get", "tier"], "corridor"],
        paint: {
          "line-color": "rgba(232, 230, 219, 0.22)",
          "line-width": ["interpolate", ["linear"], ["zoom"], 13, 1, 16, 2.4, 18, 4],
        },
      },
      {
        id: "ge-dallas-streets-arterial",
        type: "line",
        source: "ge-dallas-streets",
        filter: ["==", ["get", "tier"], "arterial"],
        paint: {
          "line-color": "rgba(228, 217, 191, 0.36)",
          "line-width": ["interpolate", ["linear"], ["zoom"], 13, 1.4, 16, 3.2, 18, 6],
        },
      },
    ],
  };
}

/** @deprecated Prefer createOnlineEarthBasemapStyle / createOfflineDraftingBasemapStyle. */
export function createGhostEarthBasemapStyle(includeOnlineTiles: boolean): StyleSpecification {
  return includeOnlineTiles
    ? createOnlineEarthBasemapStyle()
    : createOfflineDraftingBasemapStyle();
}
