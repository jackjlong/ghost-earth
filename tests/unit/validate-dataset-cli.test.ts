import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runValidateDatasetCli } from "../../scripts/validate-dataset.js";
import { createDallasFixture } from "./fixtures/dallas-fixture.js";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ghost-earth-cli-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("scripts/validate-dataset.ts", () => {
  it("validates a valid dataset JSON file and prints real metrics", () => {
    const dir = makeTempDir();
    const datasetPath = path.join(dir, "public", "datasets", "dallas-core.json");
    fs.mkdirSync(path.dirname(datasetPath), { recursive: true });
    fs.writeFileSync(datasetPath, JSON.stringify(createDallasFixture()), "utf-8");

    const res = runValidateDatasetCli([], dir);
    expect(res.exitCode).toBe(0);
    expect(res.valid).toBe(true);
    expect(res.output).toMatch(/VALID/i);
    expect(res.output).toContain("Dallas");
    expect(res.output).toMatch(/Structures:\s+7/);
    expect(res.output).toMatch(/Claims:\s+4/);
  });

  it("reports validation errors and exits non-zero for an invalid dataset", () => {
    const dir = makeTempDir();
    const badPath = path.join(dir, "bad.json");
    const bad = createDallasFixture();
    bad.claims[0]!.sourceIds = ["src-missing"];
    fs.writeFileSync(badPath, JSON.stringify(bad), "utf-8");

    const res = runValidateDatasetCli([badPath], dir);
    expect(res.exitCode).toBe(1);
    expect(res.valid).toBe(false);
    expect(res.output).toContain("DANGLING_SOURCE_REF");
  });

  it("handles missing dataset file cleanly with optional --allow-missing", () => {
    const dir = makeTempDir();
    const failRes = runValidateDatasetCli([], dir);
    expect(failRes.exitCode).toBe(1);
    expect(failRes.output).toMatch(/not found/i);

    const allowRes = runValidateDatasetCli(["--allow-missing"], dir);
    expect(allowRes.exitCode).toBe(0);
  });
});
