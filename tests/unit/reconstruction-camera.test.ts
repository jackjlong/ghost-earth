import { describe, expect, it } from "vitest";
import {
  RECONSTRUCTION_FRAME_ZOOM,
  RECONSTRUCTION_LABEL_MIN_ZOOM,
  RECONSTRUCTION_MAX_PITCH,
  RECONSTRUCTION_MIN_PITCH,
  RECONSTRUCTION_MIN_ZOOM,
  RECONSTRUCTION_PITCH,
} from "../../apps/explorer/src/features/map/GhostMapPane";

describe("reconstruction camera constants", () => {
  it("keeps pitch high enough that extrusions read as volumes", () => {
    expect(RECONSTRUCTION_PITCH).toBeGreaterThanOrEqual(60);
    expect(RECONSTRUCTION_MIN_PITCH).toBeGreaterThanOrEqual(50);
    expect(RECONSTRUCTION_MIN_PITCH).toBeLessThan(RECONSTRUCTION_PITCH);
    expect(RECONSTRUCTION_MAX_PITCH).toBeGreaterThan(RECONSTRUCTION_PITCH);
  });

  it("opens at city scale without allowing a sparse nadir overview", () => {
    expect(RECONSTRUCTION_FRAME_ZOOM).toBeGreaterThanOrEqual(RECONSTRUCTION_MIN_ZOOM);
    expect(RECONSTRUCTION_MIN_ZOOM).toBeGreaterThanOrEqual(14.5);
  });

  it("exports a single pitch floor used by both canvas boot and pane limits", () => {
    expect(RECONSTRUCTION_MIN_PITCH).toBeGreaterThanOrEqual(50);
    expect(RECONSTRUCTION_PITCH).toBeGreaterThanOrEqual(RECONSTRUCTION_MIN_PITCH);
  });

  it("fades researched name labels in at zoom near the reconstruction frame", () => {
    expect(RECONSTRUCTION_LABEL_MIN_ZOOM).toBeGreaterThanOrEqual(15);
    expect(RECONSTRUCTION_LABEL_MIN_ZOOM).toBeLessThan(RECONSTRUCTION_FRAME_ZOOM + 1);
  });
});
