import { describe, expect, it } from "vitest";
import {
  askThePast,
  buildLineageGraph,
  getEntityDossier,
  getEvidenceLensTarget,
} from "@ghost-earth/evidence-engine";
import { createDallasFixture } from "./fixtures/dallas-fixture.js";

function extractCitedSourceIds(paragraphs: readonly string[]): string[] {
  const ids: string[] = [];
  const regex = /\[([a-z0-9-]+)\]/gi;
  for (const p of paragraphs) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(p)) !== null) {
      if (match[1]) ids.push(match[1]);
    }
  }
  return Array.from(new Set(ids));
}

describe("@ghost-earth/evidence-engine", () => {
  describe("getEntityDossier", () => {
    it("assembles a full provenance dossier for a structure including place, occupancies, events, claims, crops, photos, neighbors, and succession", () => {
      const fixture = createDallasFixture();
      const dossier = getEntityDossier(fixture, "struct-oriental-hotel");

      expect(dossier).not.toBeNull();
      expect(dossier!.entityType).toBe("structure");
      expect(dossier!.place?.id).toBe("place-oriental-site");
      expect(dossier!.structures.map((s) => s.id)).toContain("struct-oriental-hotel");
      expect(dossier!.structures.map((s) => s.id)).toContain("struct-baker-hotel");
      expect(dossier!.occupancies.some((o) => o.organization?.id === "org-oriental-hotel-co")).toBe(
        true,
      );
      expect(dossier!.events.some((e) => e.id === "evt-oriental-demolition")).toBe(true);
      expect(dossier!.claims.some((c) => c.claim.id === "claim-oriental-1905")).toBe(true);
      expect(dossier!.evidenceRegions.some((r) => r.region.sheetId === "sheet-1905-01")).toBe(true);
      expect(dossier!.photographs.some((p) => p.id === "photo-oriental-1904")).toBe(true);
      expect(dossier!.relatedNeighbors.some((n) => n.id === "struct-baker-hotel")).toBe(true);
      expect(dossier!.succession?.steps.length).toBeGreaterThanOrEqual(4);
      expect(dossier!.sources.some((s) => s.id === "src-sanborn-1905")).toBe(true);
    });

    it("resolves dossiers for organizations and infrastructure, and returns null for unknown IDs", () => {
      const fixture = createDallasFixture();
      const orgDossier = getEntityDossier(fixture, "org-sanger-bros");
      expect(orgDossier?.entityType).toBe("organization");
      expect(orgDossier?.occupancies.length).toBe(1);
      expect(orgDossier?.place?.id).toBe("place-sanger-block");

      const infraDossier = getEntityDossier(fixture, "infra-tp-railway");
      expect(infraDossier?.entityType).toBe("infrastructure");
      expect(infraDossier?.sources.length).toBeGreaterThanOrEqual(2);

      expect(getEntityDossier(fixture, "nonexistent-id")).toBeNull();
    });
  });

  describe("getEvidenceLensTarget", () => {
    it("resolves exact map sheet and pixel crop box with normalized coordinates for a mapped claim", () => {
      const fixture = createDallasFixture();
      const target = getEvidenceLensTarget(fixture, "claim-oriental-1905");

      expect(target).not.toBeNull();
      expect(target!.hasVisualEvidence).toBe(true);
      expect(target!.mapSheet?.id).toBe("sheet-1905-01");
      expect(target!.primarySource?.id).toBe("src-sanborn-1905");
      expect(target!.cropBox).toEqual({ x: 2950, y: 1850, width: 380, height: 340 });
      expect(target!.normalizedCropBox).not.toBeNull();
      expect(target!.normalizedCropBox!.xNorm).toBeCloseTo(2950 / 4800, 4);
      expect(target!.normalizedCropBox!.yNorm).toBeCloseTo(1850 / 3600, 4);
      expect(target!.caption).toMatch(/Oriental Hotel/i);
    });

    it("transparently reports textual archival claims without pixel crop regions", () => {
      const fixture = createDallasFixture();
      const target = getEvidenceLensTarget(fixture, "claim-sanger-directory");

      expect(target).not.toBeNull();
      expect(target!.hasVisualEvidence).toBe(false);
      expect(target!.cropBox).toBeNull();
      expect(target!.sources.map((s) => s.id)).toContain("src-dir-1902");
      expect(target!.disclosureNote).toMatch(/without.*crop/i);

      expect(getEvidenceLensTarget(fixture, "claim-unknown")).toBeNull();
    });
  });

  describe("buildLineageGraph", () => {
    it("builds a multi-hop lineage graph of nodes and typed edges around a center entity", () => {
      const fixture = createDallasFixture();
      const graph = buildLineageGraph(fixture, "struct-oriental-hotel", 2);

      expect(graph.centerEntityId).toBe("struct-oriental-hotel");
      expect(graph.nodes.find((n) => n.id === "struct-oriental-hotel")?.isCenter).toBe(true);
      expect(graph.nodes.find((n) => n.id === "struct-baker-hotel")?.hopDistance).toBe(1);
      expect(graph.nodes.find((n) => n.id === "place-oriental-site")?.hopDistance).toBe(1);
      expect(
        graph.edges.some(
          (e) =>
            e.type === "REPLACED_BY" &&
            e.fromId === "struct-oriental-hotel" &&
            e.toId === "struct-baker-hotel",
        ),
      ).toBe(true);
    });
  });

  describe("askThePast", () => {
    it("answers vanished-building corridor queries with inline [sourceId] citations grounded strictly in dataset sources", () => {
      const fixture = createDallasFixture();
      const sourceIdSet = new Set(fixture.sources.map((s) => s.id));

      const res = askThePast(fixture, "What buildings vanished along Elm Street?", {
        selectedYear: 1905,
      });

      expect(res.intent).toBe("vanished_structures");
      expect(res.hasEvidenceGap).toBe(false);
      expect(res.highlightedEntityIds).toContain("struct-elm-theater");
      expect(res.paragraphs.join(" ")).toMatch(/Elm Street Opera House/i);

      const cited = extractCitedSourceIds(res.paragraphs);
      expect(cited.length).toBeGreaterThan(0);
      for (const sid of cited) {
        expect(sourceIdSet.has(sid)).toBe(true);
        expect(res.referencedSources.some((s) => s.id === sid)).toBe(true);
      }
    });

    it("discloses observation-year fallback when asked about an unobserved year like 1908", () => {
      const fixture = createDallasFixture();
      const res = askThePast(fixture, "What stood on Commerce Street in 1908?", {
        selectedYear: 1908,
      });

      expect(res.resolvedYear).toBe(1905);
      expect(res.observationDisclosure).toContain("1905");
      expect(res.uncertaintyNotes.some((n) => n.includes("1908") && n.includes("1905"))).toBe(true);
      expect(res.highlightedEntityIds).toContain("struct-oriental-hotel");
      expect(res.referencedSources.some((s) => s.id === "src-sanborn-1905")).toBe(true);
    });

    it("answers site succession, business occupancy, evidence provenance, infrastructure, and urban change questions", () => {
      const fixture = createDallasFixture();

      // 1. Site succession using selectedPlaceId
      const succ = askThePast(fixture, "What stood here before the current building?", {
        selectedYear: 2025,
        selectedPlaceId: "place-oriental-site",
      });
      expect(succ.intent).toBe("site_succession");
      expect(succ.paragraphs.join(" ")).toMatch(/Oriental Hotel/i);
      expect(succ.paragraphs.join(" ")).toMatch(/Baker Hotel/i);
      expect(succ.referencedSources.length).toBeGreaterThan(0);

      // 2. Businesses / occupants
      const biz = askThePast(fixture, "What businesses operated at Sanger Brothers?", {
        selectedYear: 1905,
      });
      expect(biz.intent).toBe("occupants_businesses");
      expect(biz.paragraphs.join(" ")).toMatch(/Sanger Brothers/i);
      expect(biz.referencedSources.some((s) => s.id === "src-dir-1902")).toBe(true);

      // 3. Evidence provenance
      const prov = askThePast(fixture, "What evidence supports the Oriental Hotel?", {
        selectedYear: 1905,
      });
      expect(prov.intent).toBe("evidence_provenance");
      expect(prov.matchedClaims.some((c) => c.id === "claim-oriental-1905")).toBe(true);
      expect(prov.referencedSources.some((s) => s.id === "src-sanborn-1905")).toBe(true);

      // 4. Infrastructure
      const infra = askThePast(fixture, "Where did the railways and Trinity River run?", {
        selectedYear: 1905,
      });
      expect(infra.intent).toBe("infrastructure");
      expect(infra.highlightedEntityIds).toContain("infra-tp-railway");
      expect(infra.highlightedEntityIds).toContain("infra-trinity-old-channel");

      // 5. Urban change between two years
      const change = askThePast(fixture, "How did downtown change between 1885 and 1905?", {
        selectedYear: 1905,
      });
      expect(change.intent).toBe("urban_change");
      expect(change.paragraphs.join(" ")).toMatch(/expanded/i);
      expect(change.uncertaintyNotes.some((n) => /coverage|unobserved/i.test(n))).toBe(true);
    });

    it("handles intersection succession ('before the present building') and corridor occupancy starter questions", () => {
      const fixture = createDallasFixture();

      const intersectionSucc = askThePast(
        fixture,
        "What stood on Commerce & Akard before the present building?",
        { selectedYear: 2025 },
      );
      expect(intersectionSucc.intent).toBe("site_succession");
      expect(intersectionSucc.hasEvidenceGap).toBe(false);
      expect(intersectionSucc.highlightedEntityIds).toContain("place-oriental-site");
      expect(intersectionSucc.paragraphs.join(" ")).toMatch(/Oriental Hotel/i);
      expect(intersectionSucc.paragraphs.join(" ")).toMatch(/Baker Hotel/i);

      const corridorBiz = askThePast(fixture, "Which businesses occupied this corridor?", {
        selectedYear: 1905,
        selectedPlaceId: "place-elm-theater", // on Elm Street corridor -> should find Sanger Brothers on Elm Street!
      });
      expect(corridorBiz.intent).toBe("occupants_businesses");
      expect(corridorBiz.hasEvidenceGap).toBe(false);
      expect(corridorBiz.paragraphs.join(" ")).toMatch(/Sanger Brothers/i);
    });

    it("never hallucinates and returns an honest evidence gap message when no records match", () => {
      const fixture = createDallasFixture();
      const res = askThePast(fixture, "What buildings stood on Atlantis Boulevard in 1840?", {
        selectedYear: 1840,
      });

      expect(res.hasEvidenceGap).toBe(true);
      expect(res.highlightedEntityIds).toEqual([]);
      expect(res.referencedSources).toEqual([]);
      expect(extractCitedSourceIds(res.paragraphs)).toEqual([]);
      expect(res.paragraphs.join(" ")).toMatch(/no documented|not documented|no archival/i);
    });
  });
});
