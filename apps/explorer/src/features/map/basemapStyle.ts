import type { Feature, FeatureCollection } from "geojson";
import type { StyleSpecification } from "maplibre-gl";
import type { LonLat } from "@ghost-earth/domain";

/**
 * Accurate WGS84 street centerlines for Downtown Dallas historic core.
 * Provides a crisp, zero-dependency architectural vector drafting basemap that renders
 * immediately offline and in sandboxed E2E browsers without remote tile or glyph failures.
 */
interface CorridorSpec {
  name: string;
  tier: "arterial" | "corridor" | "water";
  coordinates: LonLat[];
  labelAt: LonLat;
  rotationDeg?: number;
}

export const DALLAS_STREET_CORRIDORS: CorridorSpec[] = [
  // East-West Historic Commercial Spine
  {
    name: "ELM ST",
    tier: "arterial",
    coordinates: [
      [-96.8115, 32.7796],
      [-96.8075, 32.7797],
      [-96.8018, 32.7812],
      [-96.7962, 32.7825],
      [-96.7895, 32.7840],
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
      [-96.7960, 32.7816],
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
    labelAt: [-96.7985, 32.7800],
    rotationDeg: -14,
  },
  {
    name: "PACIFIC AVE",
    tier: "corridor",
    coordinates: [
      [-96.8072, 32.7809],
      [-96.8022, 32.7822],
      [-96.7965, 32.7835],
      [-96.7900, 32.7850],
    ],
    labelAt: [-96.7965, 32.7836],
    rotationDeg: -14,
  },
  {
    name: "ROSS AVE",
    tier: "corridor",
    coordinates: [
      [-96.8085, 32.7825],
      [-96.8035, 32.7840],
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
      [-96.8074, 32.7770],
      [-96.8007, 32.7785],
      [-96.7950, 32.7798],
      [-96.7895, 32.7810],
    ],
    labelAt: [-96.8025, 32.7781],
    rotationDeg: -14,
  },
  {
    name: "YOUNG ST",
    tier: "corridor",
    coordinates: [
      [-96.8085, 32.7751],
      [-96.8000, 32.7768],
      [-96.7942, 32.7780],
      [-96.7890, 32.7791],
    ],
    labelAt: [-96.7975, 32.7773],
    rotationDeg: -14,
  },
  // North-South Cross Streets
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
      [-96.8054, 32.7750],
      [-96.8054, 32.7793],
      [-96.8054, 32.7840],
    ],
    labelAt: [-96.8054, 32.7824],
    rotationDeg: 90,
  },
  {
    name: "LAMAR ST",
    tier: "corridor",
    coordinates: [
      [-96.8027, 32.7752],
      [-96.8035, 32.7798],
      [-96.8043, 32.7848],
    ],
    labelAt: [-96.8038, 32.7832],
    rotationDeg: 82,
  },
  {
    name: "GRIFFIN ST",
    tier: "corridor",
    coordinates: [
      [-96.8010, 32.7754],
      [-96.8019, 32.7802],
      [-96.8029, 32.7852],
    ],
    labelAt: [-96.8016, 32.7769],
    rotationDeg: 82,
  },
  {
    name: "AKARD ST",
    tier: "arterial",
    coordinates: [
      [-96.7982, 32.7755],
      [-96.7995, 32.7805],
      [-96.8009, 32.7860],
    ],
    labelAt: [-96.8002, 32.7838],
    rotationDeg: 78,
  },
  {
    name: "ERVAY ST",
    tier: "arterial",
    coordinates: [
      [-96.7955, 32.7760],
      [-96.7968, 32.7812],
      [-96.7982, 32.7865],
    ],
    labelAt: [-96.7975, 32.7846],
    rotationDeg: 78,
  },
  {
    name: "ST. PAUL ST",
    tier: "corridor",
    coordinates: [
      [-96.7932, 32.7766],
      [-96.7945, 32.7818],
      [-96.7958, 32.7870],
    ],
    labelAt: [-96.7938, 32.7785],
    rotationDeg: 78,
  },
  {
    name: "HARWOOD ST",
    tier: "corridor",
    coordinates: [
      [-96.7908, 32.7772],
      [-96.7922, 32.7824],
      [-96.7935, 32.7875],
    ],
    labelAt: [-96.7916, 32.7798],
    rotationDeg: 78,
  },
  // Trinity River Floodway Corridor (West of Downtown)
  {
    name: "TRINITY FLOODWAY",
    tier: "water",
    coordinates: [
      [-96.8215, 32.7890],
      [-96.8195, 32.7830],
      [-96.8178, 32.7780],
      [-96.8152, 32.7720],
    ],
    labelAt: [-96.8185, 32.7815],
    rotationDeg: 72,
  },
];

function buildGraticuleGeoJSON(): FeatureCollection {
  const features: Feature[] = [];
  const minLon = -96.835;
  const maxLon = -96.770;
  const minLat = 32.762;
  const maxLat = 32.800;
  const step = 0.0025;

  for (let lon = minLon; lon <= maxLon + 1e-6; lon += step) {
    features.push({
      type: "Feature",
      properties: { kind: "graticule" },
      geometry: {
        type: "LineString",
        coordinates: [
          [lon, minLat],
          [lon, maxLat],
        ],
      },
    });
  }
  for (let lat = minLat; lat <= maxLat + 1e-6; lat += step) {
    features.push({
      type: "Feature",
      properties: { kind: "graticule" },
      geometry: {
        type: "LineString",
        coordinates: [
          [minLon, lat],
          [maxLon, lat],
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
        properties: { name: "Downtown Dallas Core Study Extent" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [-96.814, 32.773],
              [-96.788, 32.773],
              [-96.788, 32.789],
              [-96.814, 32.789],
              [-96.814, 32.773],
            ],
          ],
        },
      },
    ],
  };
}

export function shouldEnableOnlineTilesByDefault(): boolean {
  // CARTO's public dark_nolabels endpoint now paints "API KEY REQUIRED" across every tile.
  // The local drafting basemap is the default. The layer toggle can still request CARTO.
  return false;
}

export function createGhostEarthBasemapStyle(includeOnlineTiles: boolean): StyleSpecification {
  const sources: StyleSpecification["sources"] = {
    "ge-graticule": {
      type: "geojson",
      data: buildGraticuleGeoJSON(),
    },
    "ge-study-extent": {
      type: "geojson",
      data: buildStudyExtentGeoJSON(),
    },
    "ge-dallas-streets": {
      type: "geojson",
      data: buildStreetCorridorsGeoJSON(),
    },
  };

  const layers: StyleSpecification["layers"] = [
    {
      id: "ge-background",
      type: "background",
      paint: {
        "background-color": "#111512",
      },
    },
  ];

  if (includeOnlineTiles) {
    sources["ge-carto-dark"] = {
      type: "raster",
      tiles: [
        "https://a.basemaps.cartocdn.com/dark_nolabels/{z}/{x}/{y}@2x.png",
        "https://b.basemaps.cartocdn.com/dark_nolabels/{z}/{x}/{y}@2x.png",
        "https://c.basemaps.cartocdn.com/dark_nolabels/{z}/{x}/{y}@2x.png",
      ],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors © CARTO",
    };

    layers.push({
      id: "ge-carto-dark-layer",
      type: "raster",
      source: "ge-carto-dark",
      paint: {
        "raster-opacity": 0.68,
        "raster-saturation": -0.4,
        "raster-contrast": 0.08,
        "raster-brightness-max": 0.72,
      },
    });
  }

  layers.push(
    {
      id: "ge-graticule-lines",
      type: "line",
      source: "ge-graticule",
      paint: {
        "line-color": "rgba(232, 230, 219, 0.06)",
        "line-width": 1,
      },
    },
    {
      id: "ge-study-extent-fill",
      type: "fill",
      source: "ge-study-extent",
      paint: {
        "fill-color": "#151b17",
        "fill-opacity": includeOnlineTiles ? 0.14 : 0.65,
      },
    },
    {
      id: "ge-study-extent-outline",
      type: "line",
      source: "ge-study-extent",
      paint: {
        "line-color": "rgba(200, 164, 110, 0.24)",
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
        "line-color": "rgba(95, 116, 127, 0.34)",
        "line-width": ["interpolate", ["linear"], ["zoom"], 12, 5, 16, 18],
      },
    },
    {
      id: "ge-dallas-streets-minor",
      type: "line",
      source: "ge-dallas-streets",
      filter: ["==", ["get", "tier"], "corridor"],
      paint: {
        "line-color": "rgba(232, 230, 219, 0.14)",
        "line-width": ["interpolate", ["linear"], ["zoom"], 13, 1, 16, 2.5, 18, 5],
      },
    },
    {
      id: "ge-dallas-streets-arterial",
      type: "line",
      source: "ge-dallas-streets",
      filter: ["==", ["get", "tier"], "arterial"],
      paint: {
        "line-color": "rgba(228, 217, 191, 0.24)",
        "line-width": ["interpolate", ["linear"], ["zoom"], 13, 1.5, 16, 3.6, 18, 7],
      },
    },
  );

  return {
    version: 8,
    name: "Ghost Earth Archival Dark",
    sources,
    layers,
  };
}
