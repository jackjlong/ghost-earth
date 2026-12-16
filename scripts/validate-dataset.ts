import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateDataset } from "@ghost-earth/data-schema";

export interface ValidateCliResult {
  exitCode: number;
  valid: boolean;
  output: string;
}

const DEFAULT_DATASET_RELATIVE_PATH = path.join("public", "datasets", "dallas-core.json");

export function runValidateDatasetCli(
  argv: readonly string[] = process.argv.slice(2),
  cwd: string = process.cwd(),
): ValidateCliResult {
  const allowRejected = argv.includes("--allow-rejected");
  const allowMissing = argv.includes("--allow-missing");
  const positionalArg = argv.find((arg) => !arg.startsWith("--"));

  const targetPath = positionalArg
    ? path.resolve(cwd, positionalArg)
    : path.resolve(cwd, DEFAULT_DATASET_RELATIVE_PATH);

  if (!fs.existsSync(targetPath)) {
    const output = `Dataset file not found at ${targetPath}.`;
    return {
      exitCode: allowMissing ? 0 : 1,
      valid: false,
      output,
    };
  }

  let parsedRaw: unknown;
  try {
    const content = fs.readFileSync(targetPath, "utf-8");
    parsedRaw = JSON.parse(content);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      exitCode: 1,
      valid: false,
      output: `Failed to parse JSON at ${targetPath}: ${message}`,
    };
  }

  const result = validateDataset(parsedRaw, { allowRejectedInPublished: allowRejected });
  const lines: string[] = [];

  lines.push(`Ghost Earth Dataset Validation — ${targetPath}`);
  lines.push(`Status: ${result.valid ? "VALID" : "INVALID"}`);

  if (result.dataset) {
    const { city, schemaVersion, generatedAt } = result.dataset;
    const m = result.metrics;
    lines.push(`City: ${city.name} (${city.id}) — schema v${schemaVersion}, generated ${generatedAt}`);
    lines.push(`Sources: ${m.sourceCount}`);
    lines.push(`Epochs: ${m.epochCount} (${result.dataset.epochs.map((e) => e.year).join(", ")})`);
    lines.push(`Map Sheets: ${m.mapSheetCount}`);
    lines.push(`Places: ${m.placeCount}`);
    lines.push(
      `Structures: ${m.structureCount} (vanished: ${m.structuresByStatus.vanished}, surviving: ${m.structuresByStatus.surviving}, altered: ${m.structuresByStatus.altered}, unresolved: ${m.structuresByStatus.unresolved})`,
    );
    lines.push(`Footprint Observations: ${m.totalFootprintObservations}`);
    lines.push(`Organizations: ${m.organizationCount}`);
    lines.push(`Occupancies: ${m.occupancyCount}`);
    lines.push(`Observations: ${m.observationCount}`);
    lines.push(`Events: ${m.eventCount}`);
    lines.push(`Claims: ${m.claimCount} (with pixel evidence crops: ${m.claimsWithEvidenceCrop})`);
    lines.push(`Graph Edges: ${m.edgeCount}`);
    lines.push(`Photographs: ${m.photographCount} (geolocated: ${m.geolocatedPhotographCount})`);
    lines.push(`Infrastructure: ${m.infrastructureCount}`);
    lines.push(`Coverage Polygons: ${m.coveragePolygonCount}`);
  }

  if (result.warnings.length > 0) {
    lines.push(`Warnings (${result.warnings.length}):`);
    for (const w of result.warnings) {
      lines.push(`  [${w.code}] ${w.path}: ${w.message}`);
    }
  }

  if (result.errors.length > 0) {
    lines.push(`Errors (${result.errors.length}):`);
    for (const e of result.errors) {
      lines.push(`  [${e.code}] ${e.path}: ${e.message}`);
    }
  }

  return {
    exitCode: result.valid ? 0 : 1,
    valid: result.valid,
    output: lines.join("\n"),
  };
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  const cliResult = runValidateDatasetCli();
  if (cliResult.exitCode === 0) {
    console.log(cliResult.output);
  } else {
    console.error(cliResult.output);
  }
  process.exit(cliResult.exitCode);
}
