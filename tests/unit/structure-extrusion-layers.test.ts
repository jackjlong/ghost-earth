import { describe, expect, it } from "vitest";
import {
  STRUCTURE_EXTRUSION_LAYERS,
  buildStructureExtrusionOpacity,
} from "../../apps/explorer/src/features/map/GhostMapPane";

describe("structure extrusion opacity", () => {
  it("uses zoom-only numeric stops for every honesty layer", () => {
    for (const layer of STRUCTURE_EXTRUSION_LAYERS) {
      const expr = buildStructureExtrusionOpacity(layer.opacity);
      expect(expr[0]).toBe("interpolate");
      for (let i = 3; i < expr.length; i += 2) {
        expect(typeof expr[i]).toBe("number");
      }
    }
  });
});
