import { describe, expect, it } from "vitest";
import {
  buildLocationSuccession,
  evaluateStructureTemporalState,
  getNextObservationYear,
  isStructureActiveInYear,
  resolveObservationForYear,
} from "@ghost-earth/temporal-engine";
import { createDallasFixture, makeTemporalBounds } from "./fixtures/dallas-fixture.js";

describe("@ghost-earth/temporal-engine", () => {
  describe("resolveObservationForYear", () => {
    it("distinguishes exact observation years from nearest available fallback years with transparent disclosure", () => {
      const fixture = createDallasFixture();

      const exact = resolveObservationForYear(fixture.epochs, 1905);
      expect(exact.selectedYear).toBe(1905);
      expect(exact.observationYear).toBe(1905);
      expect(exact.matchedEpoch?.id).toBe("epoch-1905");
      expect(exact.isExactMatch).toBe(true);
      expect(exact.yearDelta).toBe(0);
      expect(exact.disclosureText).toContain("1905");

      const nearest = resolveObservationForYear(fixture.epochs, 1908);
      expect(nearest.selectedYear).toBe(1908);
      expect(nearest.observationYear).toBe(1905);
      expect(nearest.matchedEpoch?.id).toBe("epoch-1905");
      expect(nearest.isExactMatch).toBe(false);
      expect(nearest.yearDelta).toBe(3);
      expect(nearest.disclosureText).toBe("1905 observation — nearest available source to 1908.");
    });

    it("breaks ties conservatively in favor of the earlier observation and handles empty epochs", () => {
      const fixture = createDallasFixture();
      // 1895 is equidistant between 1885 and 1905
      const tie = resolveObservationForYear(fixture.epochs, 1895);
      expect(tie.observationYear).toBe(1885);
      expect(tie.isExactMatch).toBe(false);

      const empty = resolveObservationForYear([], 1905);
      expect(empty.matchedEpoch).toBeNull();
      expect(empty.observationYear).toBeNull();
      expect(empty.isExactMatch).toBe(false);
      expect(empty.disclosureText).toMatch(/no observation/i);
    });
  });

  describe("isStructureActiveInYear", () => {
    it("separates documented existence, inferred intervals, construction/demolition uncertainty, and before/after states", () => {
      const fixture = createDallasFixture();
      const theater = fixture.structures.find((s) => s.id === "struct-elm-theater")!;
      // earliestPossibleConstruction: 1883, latestPossibleConstruction: 1885,
      // earliestKnown: 1885, latestKnown: 1905,
      // earliestPossibleDemolition: 1915, latestPossibleDemolition: 1928

      expect(isStructureActiveInYear(theater, 1880)).toBe("before_construction");
      expect(isStructureActiveInYear(theater, 1884)).toBe("uncertain");
      expect(isStructureActiveInYear(theater, 1885)).toBe("documented_present");
      expect(isStructureActiveInYear(theater, 1900)).toBe("documented_present");
      expect(isStructureActiveInYear(theater, 1910)).toBe("inferred_present");
      expect(isStructureActiveInYear(theater, 1920)).toBe("uncertain");
      expect(isStructureActiveInYear(theater, 1930)).toBe("after_demolition");

      const detail = evaluateStructureTemporalState(theater, 1920);
      expect(detail.state).toBe("uncertain");
      expect(detail.reason).toMatch(/demolition/i);
    });

    it("handles surviving structures and missing bounds cleanly", () => {
      const fixture = createDallasFixture();
      const oldRed = fixture.structures.find((s) => s.id === "struct-old-red")!;
      expect(isStructureActiveInYear(oldRed, 1885)).toBe("before_construction");
      expect(isStructureActiveInYear(oldRed, 1891)).toBe("uncertain");
      expect(isStructureActiveInYear(oldRed, 1892)).toBe("documented_present");
      expect(isStructureActiveInYear(oldRed, 2025)).toBe("documented_present");
      expect(isStructureActiveInYear(oldRed, 2026)).toBe("inferred_present");

      const unknownBoundsStruct = {
        ...oldRed,
        id: "struct-unknown",
        status: "unresolved" as const,
        footprintObservations: [],
        temporalBounds: makeTemporalBounds({
          kind: "approx",
          earliestKnown: null,
          latestKnown: null,
          earliestPossibleConstruction: null,
          latestPossibleConstruction: null,
          earliestPossibleDemolition: null,
          latestPossibleDemolition: null,
        }),
      };
      expect(isStructureActiveInYear(unknownBoundsStruct, 1905)).toBe("uncertain");
    });
  });

  describe("buildLocationSuccession", () => {
    it("builds an ordered stratigraphic succession chain including documented demolition events", () => {
      const fixture = createDallasFixture();
      const succession = buildLocationSuccession(fixture, "place-oriental-site");
      expect(succession).not.toBeNull();
      expect(succession!.place.id).toBe("place-oriental-site");

      const structureIds = succession!.steps
        .filter((s) => s.kind === "structure_state")
        .map((s) => s.entityId);
      expect(structureIds).toEqual(["struct-oriental-hotel", "struct-baker-hotel"]);

      // Must include the 1924 demolition event between Oriental Hotel and Baker Hotel
      const eventIndex = succession!.steps.findIndex(
        (s) => s.kind === "event" && s.entityId === "evt-oriental-demolition",
      );
      const orientalIndex = succession!.steps.findIndex((s) => s.entityId === "struct-oriental-hotel");
      const bakerIndex = succession!.steps.findIndex((s) => s.entityId === "struct-baker-hotel");
      expect(orientalIndex).toBeGreaterThanOrEqual(0);
      expect(eventIndex).toBeGreaterThan(orientalIndex);
      expect(bakerIndex).toBeGreaterThan(eventIndex);

      // Must terminate with contemporary state
      expect(succession!.steps[succession!.steps.length - 1]?.kind).toBe("contemporary_state");
    });

    it("explicitly marks undocumented intermediate gaps between non-contiguous structures", () => {
      const fixture = createDallasFixture();
      // Elm Street Opera House (vanished 1915–1928) -> 1200 Elm Office Tower (constructed 1960–1962)
      const succession = buildLocationSuccession(fixture, "place-elm-theater");
      expect(succession).not.toBeNull();
      expect(succession!.hasUndocumentedGaps).toBe(true);
      expect(succession!.gapCount).toBeGreaterThanOrEqual(1);

      const gapStep = succession!.steps.find((s) => s.kind === "undocumented_gap");
      expect(gapStep).toBeDefined();
      expect(gapStep!.isGap).toBe(true);
      expect(gapStep!.startYear).toBe(1928);
      expect(gapStep!.endYear).toBe(1960);

      expect(buildLocationSuccession(fixture, "place-does-not-exist")).toBeNull();
    });
  });

  describe("getNextObservationYear", () => {
    it("steps strictly across genuine observation epochs in both directions", () => {
      const fixture = createDallasFixture();
      expect(getNextObservationYear(fixture.epochs, 1885, "next")).toBe(1905);
      expect(getNextObservationYear(fixture.epochs, 1905, "forward")).toBe(1930);
      expect(getNextObservationYear(fixture.epochs, 1908, "next")).toBe(1930);
      expect(getNextObservationYear(fixture.epochs, 1908, "previous")).toBe(1905);
      expect(getNextObservationYear(fixture.epochs, 1905, "backward")).toBe(1885);
      expect(getNextObservationYear(fixture.epochs, 1885, "previous")).toBeNull();
      expect(getNextObservationYear(fixture.epochs, 2025, "next")).toBeNull();
      expect(getNextObservationYear([], 1905, "next")).toBeNull();
    });
  });
});
