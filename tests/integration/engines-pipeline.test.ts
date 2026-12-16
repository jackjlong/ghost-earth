import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { GhostEarthDataset } from "@ghost-earth/domain";
import { validateDataset } from "@ghost-earth/data-schema";
import {
  computeUrbanMorphology,
  detectUrbanChange,
  resolveHistoricalAddress,
  runSpatialXRay,
} from "@ghost-earth/spatial-engine";
import {
  buildLocationSuccession,
  getNextObservationYear,
  isStructureActiveInYear,
  resolveObservationForYear,
} from "@ghost-earth/temporal-engine";
import {
  askThePast,
  buildLineageGraph,
  getEntityDossier,
  getEvidenceLensTarget,
} from "@ghost-earth/evidence-engine";
import { createDallasFixture } from "../unit/fixtures/dallas-fixture.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATASET_PATH = path.resolve(__dirname, "../../public/datasets/dallas-core.json");
const liveDatasetExists = fs.existsSync(DATASET_PATH);

function extractInlineSourceIds(paragraphs: readonly string[]): string[] {
  const ids: string[] = [];
  const pattern = /\[([a-z0-9_-]+)\]/gi;
  for (const p of paragraphs) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(p)) !== null) {
      if (match[1]) ids.push(match[1]);
    }
  }
  return Array.from(new Set(ids));
}

function runCrossEngineSuite(label: string, getDataset: () => GhostEarthDataset): void {
  describe(`Cross-engine integration (${label})`, () => {
    it("validates dataset and resolves exact vs intermediate observation years without conflating them", () => {
      const dataset = getDataset();
      const validation = validateDataset(dataset);
      expect(validation.valid).toBe(true);

      const sortedYears = Array.from(new Set(dataset.epochs.map((e) => e.year))).sort(
        (a, b) => a - b,
      );
      expect(sortedYears.length).toBeGreaterThanOrEqual(2);

      const exactYear = sortedYears[0]!;
      const exactRes = resolveObservationForYear(dataset.epochs, exactYear);
      expect(exactRes.isExactMatch).toBe(true);
      expect(exactRes.observationYear).toBe(exactYear);

      const intermediateYear = exactYear + 3;
      if (!sortedYears.includes(intermediateYear)) {
        const approxRes = resolveObservationForYear(dataset.epochs, intermediateYear);
        expect(approxRes.isExactMatch).toBe(false);
        expect(approxRes.selectedYear).toBe(intermediateYear);
        expect(approxRes.disclosureText).toContain(String(intermediateYear));
        expect(approxRes.disclosureText).toContain(String(approxRes.observationYear));
      }

      const nextYear = getNextObservationYear(dataset.epochs, exactYear, "next");
      expect(nextYear).toBe(sortedYears[1]);
    });

    it("excavates both documented historical sites and uncovered gaps honestly with Spatial X-Ray", () => {
      const dataset = getDataset();
      const vanished = dataset.structures.find((s) => s.status === "vanished");
      expect(vanished).toBeDefined();

      const hit = runSpatialXRay(dataset, vanished!.centroid, 45);
      expect(hit.hasHistoricalEvidence).toBe(true);
      expect(hit.matchingStructures.some((m) => m.structure.id === vanished!.id)).toBe(true);
      expect(hit.chronologicalLayers.length).toBe(dataset.epochs.length);

      // Probe far edge of bbox where no downtown buildings stand
      const emptyPoint: [number, number] = [
        dataset.city.bbox[0] + 0.0005,
        dataset.city.bbox[1] + 0.0005,
      ];
      const gapProbe = runSpatialXRay(dataset, emptyPoint, 15);
      expect(gapProbe.coverageGaps.length).toBeGreaterThan(0);
      expect(gapProbe.disclosureNote.length).toBeGreaterThan(0);
    });

    it("computes coverage-controlled urban change and transparent morphology across epochs", () => {
      const dataset = getDataset();
      const sortedEpochs = [...dataset.epochs].sort((a, b) => a.year - b.year);
      const firstEpoch = sortedEpochs[0]!;
      const lastEpoch = sortedEpochs[sortedEpochs.length - 1]!;

      const change = detectUrbanChange(dataset, firstEpoch.year, lastEpoch.year);
      expect(change.fromObservationYear).toBe(firstEpoch.year);
      expect(change.toObservationYear).toBe(lastEpoch.year);
      expect(change.coverageNote.length).toBeGreaterThan(0);
      expect(Number.isFinite(change.summary.netBuiltAreaDeltaM2)).toBe(true);

      for (const epoch of sortedEpochs) {
        const morph = computeUrbanMorphology(dataset, epoch.year);
        expect(morph.observationYear).toBe(epoch.year);
        expect(morph.denominatorAreaM2).toBeGreaterThan(0);
        expect(Number.isFinite(morph.totalBuiltFootprintAreaM2)).toBe(true);
        expect(morph.coverageNote.length).toBeGreaterThan(0);
        expect(morph.method.length).toBeGreaterThan(0);
      }
    });

    it("assembles entity dossier, Evidence Lens crop, location succession, and lineage graph end-to-end", () => {
      const dataset = getDataset();
      const mappedClaim = dataset.claims.find((c) => Boolean(c.evidenceRegion));
      expect(mappedClaim).toBeDefined();

      const lensTarget = getEvidenceLensTarget(dataset, mappedClaim!.id);
      expect(lensTarget).not.toBeNull();
      expect(lensTarget!.hasVisualEvidence).toBe(true);
      expect(lensTarget!.mapSheet).not.toBeNull();
      expect(lensTarget!.normalizedCropBox).not.toBeNull();
      expect(lensTarget!.normalizedCropBox!.xNorm).toBeGreaterThanOrEqual(0);
      expect(lensTarget!.normalizedCropBox!.yNorm).toBeGreaterThanOrEqual(0);
      expect(
        lensTarget!.normalizedCropBox!.xNorm + lensTarget!.normalizedCropBox!.widthNorm,
      ).toBeLessThanOrEqual(1.0001);
      expect(
        lensTarget!.normalizedCropBox!.yNorm + lensTarget!.normalizedCropBox!.heightNorm,
      ).toBeLessThanOrEqual(1.0001);

      const dossier = getEntityDossier(dataset, mappedClaim!.subjectEntityId);
      expect(dossier).not.toBeNull();
      expect(dossier!.sources.length).toBeGreaterThanOrEqual(1);

      const targetPlaceId = dossier!.place?.id ?? dataset.places[0]!.id;
      const succession = buildLocationSuccession(dataset, targetPlaceId);
      expect(succession).not.toBeNull();
      expect(succession!.steps.length).toBeGreaterThanOrEqual(1);
      expect(succession!.steps[succession!.steps.length - 1]!.kind).toBe("contemporary_state");

      const graph = buildLineageGraph(dataset, targetPlaceId, 2);
      expect(graph.nodes.some((n) => n.id === targetPlaceId && n.isCenter)).toBe(true);

      const firstStruct = dataset.structures[0]!;
      const state = isStructureActiveInYear(firstStruct, dataset.city.defaultYear);
      expect([
        "documented_present",
        "inferred_present",
        "before_construction",
        "after_demolition",
        "uncertain",
      ]).toContain(state);
    });

    it("grounds every Ask the Past inline citation strictly in dataset.sources and resolves historical addresses", () => {
      const dataset = getDataset();
      const validSourceIds = new Set(dataset.sources.map((s) => s.id));

      const queries = [
        "What vanished buildings stood downtown?",
        "What existed along Elm Street in 1905?",
        "What businesses occupied this corridor?",
        "What stood on Mars in 1850?",
      ];

      for (const query of queries) {
        const answer = askThePast(dataset, query, { selectedYear: dataset.city.defaultYear });
        expect(answer.paragraphs.length).toBeGreaterThan(0);

        const inlineIds = extractInlineSourceIds(answer.paragraphs);
        for (const citedId of inlineIds) {
          expect(
            validSourceIds.has(citedId),
            `askThePast("${query}") cited unknown sourceId [${citedId}]`,
          ).toBe(true);
        }
        for (const src of answer.referencedSources) {
          expect(validSourceIds.has(src.id)).toBe(true);
        }
      }

      const firstPlace = dataset.places[0]!;
      const addressQuery =
        firstPlace.historicalAddresses[0]?.address ??
        firstPlace.modernAddress ??
        firstPlace.name;
      const resolved = resolveHistoricalAddress(dataset, addressQuery);
      expect(resolved.matches.length).toBeGreaterThan(0);
      expect(resolved.disclosureNote.length).toBeGreaterThan(0);
    });
  });
}

runCrossEngineSuite("deterministic Dallas fixture", () => createDallasFixture());

describe.skipIf(!liveDatasetExists)("Live published Dallas bundle cross-engine suite", () => {
  let cached: GhostEarthDataset | null = null;
  const loadLive = (): GhostEarthDataset => {
    if (!cached) {
      cached = JSON.parse(fs.readFileSync(DATASET_PATH, "utf-8")) as GhostEarthDataset;
    }
    return cached;
  };
  runCrossEngineSuite("public/datasets/dallas-core.json", loadLive);
});
