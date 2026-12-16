import { describe, expect, it } from "vitest";
import {
  STRUCTURE_EXTRUSION_LAYERS,
  buildStructureExtrusionOpacity,
  isZoomOnlyOpacityExpression,
} from "../../apps/explorer/src/features/map/GhostMapPane";

describe("structure extrusion opacity", () => {
  it("uses zoom-only numeric stops for every honesty layer", () => {
    for (const layer of STRUCTURE_EXTRUSION_LAYERS) {
      const expr = buildStructureExtrusionOpacity(layer.opacity);
      expect(expr[0]).toBe("interpolate");
      // Opacity outputs live at indices 4, 6, 8 (zoom inputs are 3, 5, 7).
      for (let i = 4; i < expr.length; i += 2) {
        expect(typeof expr[i]).toBe("number");
        expect(Number.isFinite(expr[i] as number)).toBe(true);
      }
      expect(isZoomOnlyOpacityExpression(expr)).toBe(true);
    }
  });

  it("rejects data-driven match/get opacity outputs, including nested forms", () => {
    const forgedWithMatch = [
      "interpolate",
      ["linear"],
      ["zoom"],
      13.2,
      ["match", ["get", "heightClass"], "documented", 0.9, 0.5],
      15.2,
      0.8,
      17.5,
      0.95,
    ];
    const forgedWithNestedGet = [
      "interpolate",
      ["linear"],
      ["zoom"],
      13.2,
      0.5,
      15.2,
      ["case", ["==", ["get", "heightClass"], "estimated"], 0.7, 0.4],
      17.5,
      0.9,
    ];
    expect(isZoomOnlyOpacityExpression(forgedWithMatch)).toBe(false);
    expect(isZoomOnlyOpacityExpression(forgedWithNestedGet)).toBe(false);
  });
});
