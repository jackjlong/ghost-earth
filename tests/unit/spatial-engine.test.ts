import { describe, expect, it } from "vitest";
import {
  computePolygonIntersectionAreaM2,
  computePolygonIoU,
  computeUrbanMorphology,
  detectUrbanChange,
  distanceMeters,
  distancePointToPolygonMeters,
  pointInPolygon,
  polygonAreaM2,
  polygonCentroid,
  projectToLocalMeters,
  resolveHistoricalAddress,
  runSpatialXRay,
  unprojectFromLocalMeters,
} from "@ghost-earth/spatial-engine";
import type { GeoJSONPolygon, LonLat } from "@ghost-earth/domain";
import { createDallasFixture, makeRectPolygon } from "./fixtures/dallas-fixture.js";

describe("@ghost-earth/spatial-engine", () => {
  describe("planar metric projection and geometry primitives", () => {
    const origin: LonLat = [-96.803, 32.7805];

    it("projects and unprojects local tangent meters accurately around Dallas centroid", () => {
      const target: LonLat = [-96.801, 32.782];
      const xy = projectToLocalMeters(target, origin);
      expect(xy[0]).toBeGreaterThan(150);
      expect(xy[0]).toBeLessThan(210);
      expect(xy[1]).toBeGreaterThan(150);
      expect(xy[1]).toBeLessThan(180);

      const roundTrip = unprojectFromLocalMeters(xy, origin);
      expect(roundTrip[0]).toBeCloseTo(target[0], 7);
      expect(roundTrip[1]).toBeCloseTo(target[1], 7);

      const planarDist = Math.hypot(xy[0], xy[1]);
      const haversineDist = distanceMeters(origin, target);
      expect(Math.abs(planarDist - haversineDist)).toBeLessThan(0.5);
    });

    it("computes point-in-polygon with holes and exact distance-to-polygon in meters", () => {
      const courtyard: GeoJSONPolygon = {
        type: "Polygon",
        coordinates: [
          [
            [-96.805, 32.78],
            [-96.803, 32.78],
            [-96.803, 32.782],
            [-96.805, 32.782],
            [-96.805, 32.78],
          ],
          // Interior courtyard hole
          [
            [-96.8044, 32.7806],
            [-96.8036, 32.7806],
            [-96.8036, 32.7814],
            [-96.8044, 32.7814],
            [-96.8044, 32.7806],
          ],
        ],
      };

      expect(pointInPolygon([-96.8048, 32.7802], courtyard)).toBe(true);
      expect(pointInPolygon([-96.804, 32.781], courtyard)).toBe(false); // inside hole!
      expect(pointInPolygon([-96.806, 32.781], courtyard)).toBe(false); // outside

      expect(distancePointToPolygonMeters([-96.8048, 32.7802], courtyard, origin)).toBe(0);
      const outsideDist = distancePointToPolygonMeters([-96.806, 32.781], courtyard, origin);
      expect(outsideDist).toBeGreaterThan(80);
      expect(outsideDist).toBeLessThan(110);

      const area = polygonAreaM2(courtyard, origin);
      expect(area).toBeGreaterThan(25000);
      const center = polygonCentroid(courtyard, origin);
      expect(center[0]).toBeCloseTo(-96.804, 4);
      expect(center[1]).toBeCloseTo(32.781, 4);
    });

    it("computes exact polygon intersection and IoU for overlapping rectangles and concave L-shapes", () => {
      const a = makeRectPolygon(-96.8045, 32.7801, -96.8041, 32.7805);
      const b = makeRectPolygon(-96.8045, 32.7801, -96.8037, 32.7805);
      const disjoint = makeRectPolygon(-96.801, 32.7801, -96.8005, 32.7805);

      expect(computePolygonIoU(a, a, origin)).toBeCloseTo(1, 5);
      expect(computePolygonIoU(a, b, origin)).toBeCloseTo(0.5, 2);
      expect(computePolygonIoU(a, disjoint, origin)).toBe(0);

      // Concave L-shaped polygon intersecting with a square covering its lower-left wing
      const lShape: GeoJSONPolygon = {
        type: "Polygon",
        coordinates: [
          [
            [-96.805, 32.78],
            [-96.803, 32.78],
            [-96.803, 32.781],
            [-96.804, 32.781],
            [-96.804, 32.782],
            [-96.805, 32.782],
            [-96.805, 32.78],
          ],
        ],
      };
      const lowerLeftWing = makeRectPolygon(-96.805, 32.78, -96.804, 32.781);
      const wingArea = polygonAreaM2(lowerLeftWing, origin);
      const interArea = computePolygonIntersectionAreaM2(lShape, lowerLeftWing, origin);
      expect(interArea).toBeCloseTo(wingArea, 0);
      // L-shape is 3 wings; overlap is 1 wing -> IoU = 1/3
      expect(computePolygonIoU(lShape, lowerLeftWing, origin)).toBeCloseTo(1 / 3, 2);
    });
  });

  describe("runSpatialXRay", () => {
    it("returns chronological layers, occupancies, events, and nearby photographs at a historic parcel", () => {
      const fixture = createDallasFixture();
      const xray = runSpatialXRay(fixture, [-96.7999, 32.77935], 25);

      expect(xray.hasHistoricalEvidence).toBe(true);
      expect(xray.matchedPlaces.map((m) => m.place.id)).toContain("place-oriental-site");
      expect(xray.contemporaryContext.summary).toMatch(/AT&T Discovery District/i);
      expect(xray.occupancies.some((o) => o.organization?.id === "org-oriental-hotel-co")).toBe(true);
      expect(xray.events.some((e) => e.id === "evt-oriental-demolition")).toBe(true);
      expect(xray.nearbyPhotographs.some((p) => p.photograph.id === "photo-oriental-1904")).toBe(true);

      const layer1905 = xray.chronologicalLayers.find((l) => l.epoch.year === 1905);
      expect(layer1905?.isCovered).toBe(true);
      expect(layer1905?.structures.some((s) => s.id === "struct-oriental-hotel")).toBe(true);

      const layer1930 = xray.chronologicalLayers.find((l) => l.epoch.year === 1930);
      expect(layer1930?.isCovered).toBe(true);
      expect(layer1930?.structures.some((s) => s.id === "struct-baker-hotel")).toBe(true);
    });

    it("explicitly discloses coverage gaps and never fabricates history when no evidence exists", () => {
      const fixture = createDallasFixture();

      // West End Cotton Warehouse: covered in 1885, uncovered in 1905
      const cottonXray = runSpatialXRay(fixture, [-96.81095, 32.785], 20);
      expect(cottonXray.coverageGaps.some((g) => g.epochId === "epoch-1905")).toBe(true);
      const layer1905 = cottonXray.chronologicalLayers.find((l) => l.epoch.year === 1905);
      expect(layer1905?.isCovered).toBe(false);
      expect(layer1905?.gapDisclosure).toMatch(/coverage/i);

      // Completely uncovered area outside all study sheets
      const emptyXray = runSpatialXRay(fixture, [-96.85, 32.82], 20);
      expect(emptyXray.hasHistoricalEvidence).toBe(false);
      expect(emptyXray.matchedPlaces).toEqual([]);
      expect(emptyXray.matchingStructures).toEqual([]);
      expect(emptyXray.coverageGaps.length).toBe(fixture.epochs.length);
      expect(emptyXray.disclosureNote).toMatch(/no documented/i);
    });
  });

  describe("detectUrbanChange", () => {
    it("never classifies absence outside the target coverage mask as demolition", () => {
      const fixture = createDallasFixture();
      const report = detectUrbanChange(fixture, 1885, 1905);

      const cotton = report.items.find((i) => i.structureId === "struct-cotton-warehouse");
      expect(cotton).toBeDefined();
      expect(cotton!.classification).toBe("unobserved");
      expect(cotton!.coveredInFrom).toBe(true);
      expect(cotton!.coveredInTo).toBe(false);
      expect(cotton!.explanation).toMatch(/coverage/i);
      expect(report.summary.demolished).toBe(0);

      // Sanger Brothers doubled footprint between 1885 and 1905 -> expanded
      const sanger = report.items.find((i) => i.structureId === "struct-sanger-bros");
      expect(sanger?.classification).toBe("expanded");
      expect(sanger!.iou).toBeCloseTo(0.5, 1);

      // Elm Street Opera House unchanged -> persisting
      const theater = report.items.find((i) => i.structureId === "struct-elm-theater");
      expect(theater?.classification).toBe("persisting");
      expect(theater!.iou).toBeCloseTo(1, 2);

      // Old Red & Oriental Hotel newly built inside 1885 coverage -> constructed
      const oldRed = report.items.find((i) => i.structureId === "struct-old-red");
      expect(oldRed?.classification).toBe("constructed");
    });

    it("detects demolitions, replacements, use changes, and footprint reductions accurately", () => {
      const fixture = createDallasFixture();
      const report1905To1930 = detectUrbanChange(fixture, 1905, 1930);

      // Elm Street Opera House inside 1930 coverage, vanished -> demolished
      const theater = report1905To1930.items.find((i) => i.structureId === "struct-elm-theater");
      expect(theater?.classification).toBe("demolished");

      // Oriental Hotel replaced by Baker Hotel -> Oriental demolished, Baker constructed
      const oriental = report1905To1930.items.find((i) => i.structureId === "struct-oriental-hotel");
      const baker = report1905To1930.items.find((i) => i.structureId === "struct-baker-hotel");
      expect(oriental?.classification).toBe("demolished");
      expect(baker?.classification).toBe("constructed");

      // 1930 -> 2025: Sanger Brothers changed from commercial department store to civic college -> use_changed
      const report1930To2025 = detectUrbanChange(fixture, 1930, 2025);
      const sanger = report1930To2025.items.find((i) => i.structureId === "struct-sanger-bros");
      expect(sanger?.classification).toBe("use_changed");

      // Test footprint reduction on a modified fixture where Old Red shrinks by 50% in 2025
      const reducedFixture = createDallasFixture();
      const oldRed = reducedFixture.structures.find((s) => s.id === "struct-old-red")!;
      oldRed.footprintObservations[2]!.geometry = makeRectPolygon(
        -96.8072,
        32.7779,
        -96.80695,
        32.7783,
      );
      const reducedReport = detectUrbanChange(reducedFixture, 1930, 2025);
      const reducedOldRed = reducedReport.items.find((i) => i.structureId === "struct-old-red");
      expect(reducedOldRed?.classification).toBe("reduced");
    });
  });

  describe("computeUrbanMorphology", () => {
    it("computes footprint counts, built area, median/distribution, land-use shares, persistence, and explicit denominator", () => {
      const fixture = createDallasFixture();
      const morph1905 = computeUrbanMorphology(fixture, 1905);

      expect(morph1905.requestedYear).toBe(1905);
      expect(morph1905.observationYear).toBe(1905);
      expect(morph1905.isExactEpochMatch).toBe(true);
      // 1905 observed structures: Old Red, Sanger Bros, Oriental Hotel, Elm Theater = 4
      expect(morph1905.structureCount).toBe(4);
      expect(morph1905.totalBuiltFootprintAreaM2).toBeGreaterThan(5000);
      expect(morph1905.medianFootprintAreaM2).toBeGreaterThan(1000);
      expect(morph1905.denominatorAreaM2).toBeGreaterThan(100000);
      expect(morph1905.builtCoverageRatio).toBeGreaterThan(0);
      expect(morph1905.builtCoverageRatio).toBeLessThan(1);
      expect(morph1905.landUseBreakdown.length).toBeGreaterThanOrEqual(3);
      expect(morph1905.studyExtent.coveragePolygonCount).toBe(1);
      expect(morph1905.coverageNote).toMatch(/coverage/i);
      expect(morph1905.method.length).toBeGreaterThan(10);

      // Persistence vs earliest epoch (1885): only 2 of the 3 1885 structures are inside 1905 coverage
      // (Sanger + Elm Theater; Cotton Warehouse is outside 1905 coverage so excluded from denominator!)
      // Both comparable 1885 structures persisted to 1905 -> persistenceRate = 1.0!
      expect(morph1905.persistenceVsEarliestEpoch.comparableBaselineCount).toBe(2);
      expect(morph1905.persistenceVsEarliestEpoch.persistedCount).toBe(2);
      expect(morph1905.persistenceVsEarliestEpoch.persistenceRate).toBeCloseTo(1, 5);
    });
  });

  describe("resolveHistoricalAddress", () => {
    it("resolves modern addresses, pre-1911 historical addresses, blocks, intersections, and street renames", () => {
      const fixture = createDallasFixture();

      const modern = resolveHistoricalAddress(fixture, "100 S Houston St");
      expect(modern.matches[0]?.place.id).toBe("place-old-red");
      expect(modern.matches[0]?.matchKind).toBe("exact_modern");

      const pre1911 = resolveHistoricalAddress(fixture, "201-215 Elm Street");
      expect(pre1911.matches[0]?.place.id).toBe("place-sanger-block");
      expect(pre1911.matches[0]?.matchKind).toBe("exact_historical");

      const block = resolveHistoricalAddress(fixture, "Block 76");
      expect(block.matches[0]?.place.id).toBe("place-oriental-site");

      const intersection = resolveHistoricalAddress(fixture, "Commerce and Akard");
      expect(intersection.matches[0]?.place.id).toBe("place-oriental-site");

      // Documented street rename: Sycamore Street -> Main Street -> 800 Main St (Sanger Brothers)
      const renamed = resolveHistoricalAddress(fixture, "800 Sycamore St");
      expect(renamed.appliedRenames.length).toBeGreaterThanOrEqual(1);
      expect(renamed.matches[0]?.place.id).toBe("place-sanger-block");
      expect(renamed.matches[0]?.matchKind).toBe("street_rename");

      const unknown = resolveHistoricalAddress(fixture, "99999 Imaginary Blvd");
      expect(unknown.matches).toEqual([]);
      expect(unknown.disclosureNote).toMatch(/no documented/i);
    });
  });
});
