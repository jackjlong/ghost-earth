import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  isClosedLinearRing,
  isValidWgs84LonLat,
  type BBox,
  type GeoJSONGeometry,
  type GeoJSONPolygon,
  type GhostEarthDataset,
  type LonLat,
} from "@ghost-earth/domain";
import { validateDataset } from "@ghost-earth/data-schema";
import { polygonAreaM2 } from "@ghost-earth/spatial-engine";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");
const PUBLIC_DIR = path.join(REPO_ROOT, "public");
const DATASET_PATH = path.join(PUBLIC_DIR, "datasets", "dallas-core.json");

/** Downtown research-core bbox for place/structure footprints. */
const DALLAS_DOWNTOWN_BBOX: BBox = [-96.83, 32.76, -96.77, 32.8];

const datasetExists = fs.existsSync(DATASET_PATH);
const requireDataset = process.env.REQUIRE_DATASET === "1";

function isWithinBBox(coord: LonLat, bbox: BBox): boolean {
  const [lon, lat] = coord;
  const [minLon, minLat, maxLon, maxLat] = bbox;
  return lon >= minLon && lon <= maxLon && lat >= minLat && lat <= maxLat;
}

function resolvePublicAssetPath(assetUrl: string): string {
  const clean = assetUrl.split("?")[0]!.split("#")[0]!.replace(/^\/+/, "");
  return path.join(PUBLIC_DIR, clean);
}

function assertValidPolygon(
  polygon: GeoJSONPolygon,
  label: string,
  bbox: BBox,
  origin: LonLat,
): void {
  expect(polygon.coordinates.length, `${label}: polygon must have >= 1 ring`).toBeGreaterThanOrEqual(
    1,
  );
  for (let r = 0; r < polygon.coordinates.length; r++) {
    const ring = polygon.coordinates[r]!;
    expect(
      isClosedLinearRing(ring),
      `${label} ring[${r}]: must have >= 4 valid WGS84 vertices with identical first and last coordinate`,
    ).toBe(true);
    for (let i = 0; i < ring.length; i++) {
      const pt = ring[i]!;
      expect(
        isValidWgs84LonLat(pt),
        `${label} ring[${r}][${i}]: invalid WGS84 lon/lat [${pt[0]}, ${pt[1]}]`,
      ).toBe(true);
      expect(
        isWithinBBox(pt, bbox),
        `${label} ring[${r}][${i}]: coordinate [${pt[0]}, ${pt[1]}] falls outside Dallas bbox [${bbox.join(", ")}]`,
      ).toBe(true);
    }
  }
  expect(polygonAreaM2(polygon, origin), `${label}: polygon area must be > 0 m²`).toBeGreaterThan(
    0,
  );
}

function collectPolygonsFromGeometry(
  geometry: GeoJSONGeometry,
  label: string,
): Array<{ label: string; polygon: GeoJSONPolygon }> {
  if (geometry.type === "Polygon") {
    return [{ label, polygon: geometry }];
  }
  if (geometry.type === "MultiPolygon") {
    return geometry.coordinates.map((coords, idx) => ({
      label: `${label}[${idx}]`,
      polygon: { type: "Polygon", coordinates: coords },
    }));
  }
  return [];
}

describe("Dallas published dataset availability", () => {
  it("reports availability cleanly before pipeline publication and enforces presence when REQUIRE_DATASET=1", () => {
    if (!datasetExists) {
      const message =
        `[geospatial-integrity] Published dataset not yet present at ${DATASET_PATH}. ` +
        `Run the archival pipeline to generate public/datasets/dallas-core.json; ` +
        `hard assertions activate automatically once the file exists.`;
      if (requireDataset) {
        throw new Error(message);
      }
      console.warn(message);
    }
    expect(datasetExists || !requireDataset).toBe(true);
  });
});

describe.skipIf(!datasetExists)("Geospatial & Historical Integrity — dallas-core.json", () => {
  const rawJson: unknown = datasetExists
    ? JSON.parse(fs.readFileSync(DATASET_PATH, "utf-8"))
    : null;
  const validation = datasetExists ? validateDataset(rawJson) : null;
  const dataset = rawJson as GhostEarthDataset;

  it("passes full Zod schema and referential validation via validateDataset()", () => {
    expect(validation).not.toBeNull();
    if (!validation!.valid) {
      const preview = validation!.errors
        .slice(0, 15)
        .map((e) => `${e.code} @ ${e.path}: ${e.message}`)
        .join("\n");
      throw new Error(
        `validateDataset() failed with ${validation!.errors.length} error(s):\n${preview}`,
      );
    }
    expect(validation!.valid).toBe(true);
    expect(validation!.errors).toHaveLength(0);
  });

  it("ensures every published place, structure, and core entity references >= 1 valid source", () => {
    const sourceIds = new Set(dataset.sources.map((s) => s.id));
    expect(sourceIds.size).toBeGreaterThan(0);

    for (const place of dataset.places) {
      expect(place.sourceIds.length, `place ${place.id} missing sourceIds`).toBeGreaterThanOrEqual(
        1,
      );
      for (const sid of place.sourceIds) {
        expect(sourceIds.has(sid), `place ${place.id} unknown sourceId ${sid}`).toBe(true);
      }
    }

    for (const structure of dataset.structures) {
      expect(
        structure.sourceIds.length,
        `structure ${structure.id} missing sourceIds`,
      ).toBeGreaterThanOrEqual(1);
      for (const sid of structure.sourceIds) {
        expect(sourceIds.has(sid), `structure ${structure.id} unknown sourceId ${sid}`).toBe(true);
      }
      expect(
        structure.heightDerivationNote.trim().length,
        `structure ${structure.id} must have a non-empty heightDerivationNote`,
      ).toBeGreaterThan(0);
    }

    for (const org of dataset.organizations) {
      expect(org.sourceIds.length, `org ${org.id} missing sourceIds`).toBeGreaterThanOrEqual(1);
      for (const sid of org.sourceIds) {
        expect(sourceIds.has(sid), `org ${org.id} unknown sourceId ${sid}`).toBe(true);
      }
    }

    for (const occ of dataset.occupancies) {
      expect(occ.sourceIds.length, `occupancy ${occ.id} missing sourceIds`).toBeGreaterThanOrEqual(
        1,
      );
      for (const sid of occ.sourceIds) {
        expect(sourceIds.has(sid), `occupancy ${occ.id} unknown sourceId ${sid}`).toBe(true);
      }
    }

    for (const evt of dataset.events) {
      expect(evt.sourceIds.length, `event ${evt.id} missing sourceIds`).toBeGreaterThanOrEqual(1);
      for (const sid of evt.sourceIds) {
        expect(sourceIds.has(sid), `event ${evt.id} unknown sourceId ${sid}`).toBe(true);
      }
    }

    for (const infra of dataset.infrastructure) {
      expect(infra.sourceIds.length, `infra ${infra.id} missing sourceIds`).toBeGreaterThanOrEqual(
        1,
      );
      for (const sid of infra.sourceIds) {
        expect(sourceIds.has(sid), `infra ${infra.id} unknown sourceId ${sid}`).toBe(true);
      }
    }
  });

  it("validates every claim sourceId and checks every evidenceRegion crop box against mapSheet dimensions", () => {
    const sourceIds = new Set(dataset.sources.map((s) => s.id));
    const sheetById = new Map(dataset.mapSheets.map((s) => [s.id, s]));

    for (const claim of dataset.claims) {
      expect(claim.sourceIds.length, `claim ${claim.id} missing sourceIds`).toBeGreaterThanOrEqual(
        1,
      );
      for (const sid of claim.sourceIds) {
        expect(sourceIds.has(sid), `claim ${claim.id} unknown sourceId ${sid}`).toBe(true);
      }

      if (claim.evidenceRegion) {
        const region = claim.evidenceRegion;
        const sheet = sheetById.get(region.sheetId);
        expect(
          sheet,
          `claim ${claim.id} evidenceRegion references missing mapSheet ${region.sheetId}`,
        ).toBeDefined();
        expect(region.x, `claim ${claim.id} crop x < 0`).toBeGreaterThanOrEqual(0);
        expect(region.y, `claim ${claim.id} crop y < 0`).toBeGreaterThanOrEqual(0);
        expect(region.width, `claim ${claim.id} crop width <= 0`).toBeGreaterThan(0);
        expect(region.height, `claim ${claim.id} crop height <= 0`).toBeGreaterThan(0);
        expect(
          region.x + region.width,
          `claim ${claim.id} crop right edge exceeds ${sheet!.id} width (${sheet!.imageWidthPx})`,
        ).toBeLessThanOrEqual(sheet!.imageWidthPx);
        expect(
          region.y + region.height,
          `claim ${claim.id} crop bottom edge exceeds ${sheet!.id} height (${sheet!.imageHeightPx})`,
        ).toBeLessThanOrEqual(sheet!.imageHeightPx);
      }
    }

    for (const obs of dataset.observations) {
      if (obs.evidenceRef.sheetId && obs.evidenceRef.cropBox) {
        const sheet = sheetById.get(obs.evidenceRef.sheetId);
        expect(
          sheet,
          `observation ${obs.id} references missing sheet ${obs.evidenceRef.sheetId}`,
        ).toBeDefined();
        const box = obs.evidenceRef.cropBox;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.width).toBeGreaterThan(0);
        expect(box.height).toBeGreaterThan(0);
        expect(box.x + box.width).toBeLessThanOrEqual(sheet!.imageWidthPx);
        expect(box.y + box.height).toBeLessThanOrEqual(sheet!.imageHeightPx);
      }
    }
  });

  it("verifies every polygon has closed linear rings and valid WGS84 [lon, lat] inside Dallas extents", () => {
    const origin = dataset.city.centroid;
    const cityBbox = dataset.city.bbox;
    const downtownBbox = dataset.city.downtownStudyBbox ?? DALLAS_DOWNTOWN_BBOX;

    for (const place of dataset.places) {
      expect(
        isWithinBBox(place.centroid, downtownBbox),
        `place ${place.id} centroid [${place.centroid.join(", ")}] outside Dallas downtown bbox`,
      ).toBe(true);
      for (const entry of collectPolygonsFromGeometry(place.geometry, `place:${place.id}`)) {
        assertValidPolygon(entry.polygon, entry.label, downtownBbox, origin);
      }
    }

    for (const structure of dataset.structures) {
      expect(
        isWithinBBox(structure.centroid, downtownBbox),
        `structure ${structure.id} centroid [${structure.centroid.join(", ")}] outside Dallas downtown bbox`,
      ).toBe(true);
      assertValidPolygon(structure.geometry, `structure:${structure.id}`, downtownBbox, origin);
      for (const fo of structure.footprintObservations) {
        assertValidPolygon(
          fo.geometry,
          `structure:${structure.id}:obs:${fo.observationId}`,
          downtownBbox,
          origin,
        );
      }
    }

    for (const obs of dataset.observations) {
      for (const entry of collectPolygonsFromGeometry(obs.geometry, `observation:${obs.id}`)) {
        assertValidPolygon(entry.polygon, entry.label, downtownBbox, origin);
      }
    }

    for (const infra of dataset.infrastructure) {
      for (const entry of collectPolygonsFromGeometry(infra.geometry, `infra:${infra.id}`)) {
        assertValidPolygon(entry.polygon, entry.label, downtownBbox, origin);
      }
    }

    for (const sheet of dataset.mapSheets) {
      if (sheet.coveragePolygon) {
        assertValidPolygon(
          sheet.coveragePolygon,
          `mapSheet:${sheet.id}:coveragePolygon`,
          cityBbox,
          origin,
        );
      }
    }

    for (const cov of dataset.coveragePolygons) {
      for (const entry of collectPolygonsFromGeometry(cov.geometry, `coverage:${cov.id}`)) {
        assertValidPolygon(entry.polygon, entry.label, cityBbox, origin);
      }
    }
  });

  it("verifies every georeferenced mapSheet points to a real file in public/, has valid bounds, and non-negative UTM RMS error", () => {
    expect(dataset.mapSheets.length).toBeGreaterThan(0);

    let sheetsWithMeasuredRms = 0;
    for (const sheet of dataset.mapSheets) {
      const assetPath = resolvePublicAssetPath(sheet.imageUrl);
      expect(
        fs.existsSync(assetPath),
        `mapSheet ${sheet.id} imageUrl '${sheet.imageUrl}' missing on disk at ${assetPath}`,
      ).toBe(true);
      const stat = fs.statSync(assetPath);
      expect(stat.size, `mapSheet ${sheet.id} image file is empty`).toBeGreaterThan(0);

      const [minLon, minLat, maxLon, maxLat] = sheet.bounds;
      expect(minLon, `mapSheet ${sheet.id} minLon >= maxLon`).toBeLessThan(maxLon);
      expect(minLat, `mapSheet ${sheet.id} minLat >= maxLat`).toBeLessThan(maxLat);
      expect(isValidWgs84LonLat([minLon, minLat])).toBe(true);
      expect(isValidWgs84LonLat([maxLon, maxLat])).toBe(true);

      expect(sheet.imageWidthPx).toBeGreaterThan(0);
      expect(sheet.imageHeightPx).toBeGreaterThan(0);

      if (sheet.georef.rmsErrorMeters !== null) {
        expect(
          Number.isFinite(sheet.georef.rmsErrorMeters),
          `mapSheet ${sheet.id} rmsErrorMeters not finite`,
        ).toBe(true);
        expect(
          sheet.georef.rmsErrorMeters,
          `mapSheet ${sheet.id} rmsErrorMeters must be >= 0`,
        ).toBeGreaterThanOrEqual(0);
        sheetsWithMeasuredRms += 1;
      }
      expect(sheet.georef.estimatedUncertaintyMeters).toBeGreaterThanOrEqual(0);
    }

    expect(
      sheetsWithMeasuredRms,
      "at least one georeferenced mapSheet should carry a measured UTM RMS error",
    ).toBeGreaterThan(0);
  });

  it("verifies every photograph points to a real local image in public/ and has non-empty rights metadata", () => {
    expect(dataset.photographs.length).toBeGreaterThan(0);

    for (const photo of dataset.photographs) {
      const imagePath = resolvePublicAssetPath(photo.imageUrl);
      expect(
        fs.existsSync(imagePath),
        `photograph ${photo.id} imageUrl '${photo.imageUrl}' missing on disk at ${imagePath}`,
      ).toBe(true);
      expect(fs.statSync(imagePath).size, `photograph ${photo.id} file is empty`).toBeGreaterThan(
        0,
      );

      if (photo.thumbnailUrl.startsWith("/")) {
        const thumbPath = resolvePublicAssetPath(photo.thumbnailUrl);
        expect(
          fs.existsSync(thumbPath),
          `photograph ${photo.id} thumbnailUrl '${photo.thumbnailUrl}' missing on disk`,
        ).toBe(true);
      }

      expect(
        photo.rights.trim().length,
        `photograph ${photo.id} must have a non-empty rights string`,
      ).toBeGreaterThan(0);
      expect(
        photo.sourceUrl.trim().length,
        `photograph ${photo.id} must have a non-empty sourceUrl`,
      ).toBeGreaterThan(0);
    }
  });

  it("ensures zero rejected entities leaked into any published collection", () => {
    const checkList = (name: string, items: ReadonlyArray<{ id: string; reviewStatus?: string }>) => {
      const rejected = items.filter((i) => i.reviewStatus === "rejected").map((i) => i.id);
      expect(rejected, `rejected records leaked into ${name}: ${rejected.join(", ")}`).toEqual([]);
    };

    checkList("places", dataset.places);
    checkList("structures", dataset.structures);
    checkList("organizations", dataset.organizations);
    checkList("occupancies", dataset.occupancies);
    checkList("observations", dataset.observations);
    checkList("events", dataset.events);
    checkList("claims", dataset.claims);
    checkList("mapSheets", dataset.mapSheets);
    checkList("photographs", dataset.photographs);
    checkList("infrastructure", dataset.infrastructure);
  });

  it("meets or exceeds minimum Dallas release criteria and logs exact measured counts", () => {
    const metrics = validation!.metrics;
    const rmsValues = dataset.mapSheets
      .map((s) => s.georef.rmsErrorMeters)
      .filter((v): v is number => v !== null);
    const minRms = rmsValues.length > 0 ? Math.min(...rmsValues) : null;
    const maxRms = rmsValues.length > 0 ? Math.max(...rmsValues) : null;
    const successionEdges = dataset.edges.filter(
      (e) => e.type === "REPLACED_BY" || e.type === "PRECEDED_BY",
    ).length;

    console.info(
      "[geospatial-integrity] Measured dallas-core.json counts:",
      JSON.stringify({
        sources: metrics.sourceCount,
        epochs: metrics.epochCount,
        mapSheets: metrics.mapSheetCount,
        places: metrics.placeCount,
        structures: metrics.structureCount,
        structuresByStatus: metrics.structuresByStatus,
        footprintObservations: metrics.totalFootprintObservations,
        organizations: metrics.organizationCount,
        occupancies: metrics.occupancyCount,
        observations: metrics.observationCount,
        events: metrics.eventCount,
        claims: metrics.claimCount,
        claimsWithEvidenceCrop: metrics.claimsWithEvidenceCrop,
        edges: metrics.edgeCount,
        successionEdges,
        photographs: metrics.photographCount,
        geolocatedPhotographs: metrics.geolocatedPhotographCount,
        infrastructure: metrics.infrastructureCount,
        coveragePolygons: metrics.coveragePolygonCount,
        georefRmsMetersRange: { min: minRms, max: maxRms },
      }),
    );

    expect(metrics.epochCount).toBeGreaterThanOrEqual(6);
    expect(metrics.mapSheetCount).toBeGreaterThanOrEqual(8);
    expect(metrics.sourceCount).toBeGreaterThanOrEqual(30);
    expect(metrics.placeCount).toBeGreaterThanOrEqual(25);
    expect(metrics.structureCount).toBeGreaterThanOrEqual(30);
    expect(metrics.structuresByStatus.vanished).toBeGreaterThanOrEqual(12);
    expect(metrics.organizationCount).toBeGreaterThanOrEqual(15);
    expect(metrics.occupancyCount).toBeGreaterThanOrEqual(15);
    expect(metrics.eventCount).toBeGreaterThanOrEqual(8);
    expect(metrics.claimCount).toBeGreaterThanOrEqual(50);
    expect(metrics.claimsWithEvidenceCrop).toBeGreaterThanOrEqual(20);
    expect(metrics.photographCount).toBeGreaterThanOrEqual(15);
    expect(metrics.infrastructureCount).toBeGreaterThanOrEqual(5);
    expect(metrics.edgeCount).toBeGreaterThanOrEqual(10);
    expect(successionEdges).toBeGreaterThanOrEqual(6);
    expect(metrics.coveragePolygonCount).toBeGreaterThanOrEqual(6);
  });
});
