import type maplibregl from "maplibre-gl";

function createDiagonalHatchImageData(
  size: number,
  strokeColor: string,
  backgroundColor: string,
  lineWidth: number,
  spacing: number,
  crossHatch = false,
): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return new ImageData(size, size);
  }

  ctx.fillStyle = backgroundColor;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;

  for (let offset = -size; offset < size * 2; offset += spacing) {
    ctx.beginPath();
    ctx.moveTo(offset, size);
    ctx.lineTo(offset + size, 0);
    ctx.stroke();

    if (crossHatch) {
      ctx.beginPath();
      ctx.moveTo(offset, 0);
      ctx.lineTo(offset + size, size);
      ctx.stroke();
    }
  }

  return ctx.getImageData(0, 0, size, size);
}

/**
 * Registers deterministic architectural hatching patterns onto a MapLibre map instance.
 * Provides accessible non-color pattern differentiation for vanished, altered, and unobserved footprints.
 */
export function registerArchivalHatchPatterns(map: maplibregl.Map): void {
  const patterns: Array<{
    id: string;
    stroke: string;
    bg: string;
    width: number;
    spacing: number;
    cross?: boolean;
  }> = [
    {
      id: "ge-hatch-vanished",
      stroke: "rgba(193, 108, 82, 0.78)",
      bg: "rgba(193, 108, 82, 0.22)",
      width: 1.5,
      spacing: 7,
    },
    {
      id: "ge-hatch-altered",
      stroke: "rgba(200, 164, 110, 0.68)",
      bg: "rgba(200, 164, 110, 0.16)",
      width: 1.25,
      spacing: 8,
    },
    {
      id: "ge-hatch-unobserved",
      stroke: "rgba(156, 164, 154, 0.42)",
      bg: "rgba(42, 50, 48, 0.36)",
      width: 1.1,
      spacing: 8,
      cross: true,
    },
    {
      id: "ge-hatch-gap",
      stroke: "rgba(95, 116, 127, 0.36)",
      bg: "rgba(17, 21, 18, 0.34)",
      width: 1,
      spacing: 10,
    },
  ];

  for (const spec of patterns) {
    if (map.hasImage(spec.id)) continue;
    const data = createDiagonalHatchImageData(
      24,
      spec.stroke,
      spec.bg,
      spec.width,
      spec.spacing,
      spec.cross ?? false,
    );
    map.addImage(spec.id, data, { pixelRatio: 1 });
  }
}
