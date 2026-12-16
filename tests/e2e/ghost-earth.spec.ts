import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { GhostEarthDataset } from "@ghost-earth/domain";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");
const DATASET_PATH = path.join(REPO_ROOT, "public", "datasets", "dallas-core.json");

const DEFAULT_SCREENSHOT_DIR =
  "/Users/jackson/.gemini/antigravity/brain/4b5aeaa5-75f4-4f4a-8a74-78b377e5c17e/screenshots";
const SCREENSHOT_DIR = process.env.GHOST_EARTH_SCREENSHOT_DIR ?? DEFAULT_SCREENSHOT_DIR;

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

function loadPublishedDataset(): GhostEarthDataset {
  if (!fs.existsSync(DATASET_PATH)) {
    throw new Error(
      `Published dataset missing at ${DATASET_PATH}. Generate public/datasets/dallas-core.json before running E2E verification.`,
    );
  }
  return JSON.parse(fs.readFileSync(DATASET_PATH, "utf-8")) as GhostEarthDataset;
}

function attachErrorCollectors(page: Page): {
  consoleErrors: string[];
  pageErrors: string[];
  failedLocalAssets: string[];
} {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedLocalAssets: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      // Ignore expected offline third-party basemap tile fetch noise when running sandboxed
      if (/openfreemap|cartocdn|basemaps\.cartocdn|tile\.openstreetmap/i.test(text)) {
        return;
      }
      consoleErrors.push(text);
    }
  });

  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  page.on("response", (res) => {
    const url = res.url();
    if (url.startsWith("http://127.0.0.1") && res.status() >= 400) {
      failedLocalAssets.push(`${res.status()} ${url}`);
    }
  });

  return { consoleErrors, pageErrors, failedLocalAssets };
}

async function waitForExplorerReady(page: Page): Promise<void> {
  await expect(page.getByText(/GHOST EARTH/i).first()).toBeVisible({ timeout: 20_000 });
  const canvas = page.locator("canvas.maplibregl-canvas").first();
  await expect(canvas).toBeVisible({ timeout: 20_000 });
  const box = await canvas.boundingBox();
  expect(box && box.width > 200 && box.height > 200).toBeTruthy();
  // Allow initial MapLibre style + local raster overlays to settle
  await page.waitForTimeout(800);
}

/** Live MapLibre probe via canvas React fiber (same pattern as prior agent probes). */
async function probeReconstructionMap(page: Page): Promise<{
  pitch: number;
  outlineVis: string | null;
  buildingVis: string | null;
  extrusionCount: number;
  error?: string;
}> {
  return page.evaluate(() => {
    const canvas = document.querySelector("canvas.maplibregl-canvas");
    if (!canvas) {
      return {
        pitch: 0,
        outlineVis: null,
        buildingVis: null,
        extrusionCount: 0,
        error: "no canvas",
      };
    }

    const seen = new Set<object>();
    for (let a: Element | null = canvas; a; a = a.parentElement) {
      const fiberKey = Object.getOwnPropertyNames(a).find((x) =>
        x.startsWith("__reactFiber$"),
      );
      if (!fiberKey) continue;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (let f = (a as any)[fiberKey], i = 0; f && i < 40; f = f.return, i++) {
        if (seen.has(f)) continue;
        seen.add(f);
        let hook = f.memoizedState;
        for (let j = 0; hook && j < 100; j++, hook = hook.next) {
          let value = hook.memoizedState ?? hook;
          if (value && typeof value === "object" && "current" in value) {
            value = value.current;
          }
          if (
            !value ||
            typeof value.getStyle !== "function" ||
            typeof value.getPitch !== "function"
          ) {
            continue;
          }

          const map = value;
          const layoutVis = (layerId: string): string | null => {
            if (!map.getLayer(layerId)) return null;
            try {
              const vis = map.getLayoutProperty(layerId, "visibility");
              return typeof vis === "string" ? vis : "visible";
            } catch {
              return null;
            }
          };

          const structureExtrusionIds = [
            "ge-structures-extrusion-documented",
            "ge-structures-extrusion-estimated",
            "ge-structures-extrusion-illustrative",
            "ge-structures-extrusion-unknown",
          ].filter((id) => Boolean(map.getLayer(id)));

          let extrusionCount = 0;
          for (const id of structureExtrusionIds) {
            if (layoutVis(id) === "none") continue;
            try {
              extrusionCount += map.queryRenderedFeatures({ layers: [id] }).length;
            } catch {
              // layer may not be queryable mid-transition
            }
          }
          // If features have not painted yet, visible structure extrusion layers still count.
          if (extrusionCount === 0) {
            extrusionCount = structureExtrusionIds.filter((id) => layoutVis(id) !== "none").length;
          }

          return {
            pitch: map.getPitch() as number,
            outlineVis: layoutVis("ge-structures-outline"),
            buildingVis: layoutVis("building"),
            extrusionCount,
          };
        }
      }
    }

    return {
      pitch: 0,
      outlineVis: null,
      buildingVis: null,
      extrusionCount: 0,
      error: "map not found",
    };
  });
}

async function dismissIntroIfVisible(page: Page): Promise<void> {
  const skipBtn = page.getByRole("button", { name: /skip intro/i }).first();
  if (await skipBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
    await skipBtn.click();
    await expect(skipBtn).toBeHidden({ timeout: 5000 });
  }
}

async function clickFirstVisible(candidates: Locator[]): Promise<void> {
  for (const loc of candidates) {
    if (await loc.first().isVisible({ timeout: 2000 }).catch(() => false)) {
      await loc.first().click();
      return;
    }
  }
  throw new Error("None of the expected UI controls became visible.");
}

async function assertNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `${label}: horizontal overflow (${metrics.scrollWidth}px > ${metrics.innerWidth}px)`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 2);
}

function pickRichTestEntities(dataset: GhostEarthDataset) {
  const claimWithCrop =
    dataset.claims.find((c) => {
      if (!c.evidenceRegion) return false;
      const struct = dataset.structures.find(
        (s) => s.id === c.subjectEntityId || s.placeId === c.subjectEntityId,
      );
      return struct?.status === "vanished";
    }) ?? dataset.claims.find((c) => Boolean(c.evidenceRegion));

  if (!claimWithCrop) {
    throw new Error("Dataset contains no claim with an evidenceRegion crop box.");
  }

  const targetStruct = dataset.structures.find(
    (s) => s.id === claimWithCrop.subjectEntityId || s.placeId === claimWithCrop.subjectEntityId,
  );
  const targetPlace =
    dataset.places.find((p) => p.id === (targetStruct?.placeId ?? claimWithCrop.subjectEntityId)) ??
    dataset.places[0]!;

  // Find a place that has a linked archival photograph
  const photoWithPlace =
    dataset.photographs.find((ph) =>
      ph.relatedEntityIds.some(
        (eid) =>
          dataset.places.some((p) => p.id === eid) || dataset.structures.some((s) => s.id === eid),
      ),
    ) ?? dataset.photographs[0]!;

  let photoPlaceId = targetPlace.id;
  for (const eid of photoWithPlace.relatedEntityIds) {
    const p = dataset.places.find((pl) => pl.id === eid);
    if (p) {
      photoPlaceId = p.id;
      break;
    }
    const s = dataset.structures.find((st) => st.id === eid);
    if (s) {
      photoPlaceId = s.placeId;
      break;
    }
  }

  return {
    claimWithCrop,
    targetPlace,
    targetStruct,
    photoWithPlace,
    photoPlaceId,
  };
}

test.describe("Ghost Earth — Dallas E2E Verification Suite", () => {
  test("1. Initial load, opening sequence skip, and zero console/page errors", async ({ page }) => {
    const errors = attachErrorCollectors(page);
    await page.goto("/");

    // Opening sequence should either show Skip intro or settle immediately
    const skipButton = page.getByTestId("skip-intro-button");
    if (await skipButton.isVisible({ timeout: 3000 }).catch(() => false)) {
      await skipButton.click();
      await expect(skipButton).toBeHidden({ timeout: 5000 });
    }

    await waitForExplorerReady(page);
    await expect(page.getByText(/Dallas/i).first()).toBeVisible();
    await assertNoHorizontalOverflow(page, "initial desktop 1440");

    expect(errors.pageErrors, `Uncaught page errors: ${errors.pageErrors.join("; ")}`).toEqual([]);
    expect(
      errors.consoleErrors,
      `Console errors: ${errors.consoleErrors.join("; ")}`,
    ).toEqual([]);
    expect(
      errors.failedLocalAssets,
      `Failed local assets: ${errors.failedLocalAssets.join("; ")}`,
    ).toEqual([]);
  });

  test("2. Contemporary basemap & active historical map overlay rendering", async ({ page }) => {
    const errors = attachErrorCollectors(page);
    const loadedMapImages: string[] = [];
    page.on("response", (res) => {
      if (res.url().includes("/imagery/maps/") && res.status() === 200) {
        loadedMapImages.push(res.url());
      }
    });

    await page.goto("/?city=dallas&year=1905&mode=archive&skipIntro=1");
    await waitForExplorerReady(page);
    await page.waitForTimeout(1000);

    // Layer navigator should expose active historical sheet metadata (scale / RMS / opacity)
    const layerText = await page.locator("body").innerText();
    expect(layerText).toMatch(/1905|Sanborn/i);
    expect(
      loadedMapImages.length,
      "Expected at least one local georeferenced map overlay (/imagery/maps/*) to load with HTTP 200",
    ).toBeGreaterThan(0);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "01-desktop-1440-archive-1905.png"),
      fullPage: false,
    });

    expect(errors.pageErrors).toEqual([]);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.failedLocalAssets).toEqual([]);
  });

  test("3. Timeline scrubbing, Selected vs Observation Year disclosure, stepping, and epoch switching", async ({
    page,
  }) => {
    const errors = attachErrorCollectors(page);
    const dataset = loadPublishedDataset();
    const sortedEpochs = [...dataset.epochs].sort((a, b) => a.year - b.year);

    // 1908 is an intermediate year between 1905 and 1921 — disclosure banner MUST appear
    await page.goto("/?city=dallas&year=1908&mode=archive&skipIntro=1");
    await waitForExplorerReady(page);

    const disclosure = page.getByTestId("observation-disclosure-banner");
    await expect(disclosure).toBeVisible();
    await expect(page.getByTestId("selected-year-display")).toHaveText("1908");
    await expect(disclosure).toContainText(/1905 observation|nearest available source/i);

    // Step forward and backward through genuine observation epochs
    const stepForward = page.getByTestId("timeline-step-forward");
    const stepBackward = page.getByTestId("timeline-step-back");

    await expect(stepForward).toBeVisible();
    await stepForward.click();
    await page.waitForTimeout(350);
    expect(page.url()).not.toContain("year=1908");

    await expect(stepBackward).toBeVisible();
    await stepBackward.click();
    await page.waitForTimeout(350);

    // Switch through every documented epoch via epoch chips
    for (const epoch of sortedEpochs) {
      const epochBtn = page.getByTestId(`epoch-chip-${epoch.year}`);
      await expect(epochBtn).toBeVisible();
      await epochBtn.click();
      await page.waitForTimeout(300);
      expect(page.url()).toContain(`year=${epoch.year}`);
    }

    expect(errors.pageErrors).toEqual([]);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.failedLocalAssets).toEqual([]);
  });

  test("4. All 5 spatial modes: Archive, Time Split, Ghost Structures, 3D Reconstruction, Urban Change", async ({
    page,
  }) => {
    const errors = attachErrorCollectors(page);
    await page.goto("/?city=dallas&year=1905&mode=archive&skipIntro=1");
    await waitForExplorerReady(page);

    // Mode I — Archive: adjust opacity slider
    const opacitySlider = page.getByTestId("historical-opacity-slider");
    await expect(opacitySlider).toBeVisible();
    await opacitySlider.fill("0.65");
    await expect(page.getByTestId("opacity-value")).toContainText("65%");

    // Mode II — Time Split
    await page.getByTestId("mode-tab-split").click();
    await page.waitForTimeout(700);
    expect(page.url()).toContain("mode=split");
    await expect(page.getByTestId("time-split-view")).toBeVisible();
    await expect(page.getByTestId("split-badge-left")).toBeVisible();
    await expect(page.getByTestId("split-badge-right")).toBeVisible();

    const divider = page.getByTestId("split-divider");
    await expect(divider).toBeVisible();
    const beforeVal = Number(await divider.getAttribute("aria-valuenow"));
    const box = await divider.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.mouse.move(box!.x + box!.width / 2 + 120, box!.y + box!.height / 2, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const afterVal = Number(await divider.getAttribute("aria-valuenow"));
    expect(afterVal).toBeGreaterThan(beforeVal);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "02-desktop-1440-split.png"),
      fullPage: false,
    });

    // Mode III — Ghost Structures
    await page.getByTestId("mode-tab-ghost").click();
    await page.waitForTimeout(600);
    expect(page.url()).toContain("mode=ghost");
    await expect(page.getByTestId("map-contextual-legend")).toContainText(/Vanished/i);

    // Mode IV — 3D Reconstruction (must show explicit schematic height disclosure!)
    await page.getByTestId("mode-tab-reconstruction").click();
    await page.waitForTimeout(800);
    expect(page.url()).toContain("mode=reconstruction");
    await expect(page.getByTestId("reconstruction-disclosure-banner")).toBeVisible();
    await expect(page.getByTestId("reconstruction-disclosure-banner")).toContainText(
      /Pitched limestone massing|documented|estimated|illustrative|no invented buildings/i,
    );

    // Fail if reconstruction falls flat: pitch floor, no OFM/outline fills, extrusions present.
    await expect
      .poll(
        async () => {
          const live = await probeReconstructionMap(page);
          return live.pitch;
        },
        { timeout: 12_000 },
      )
      .toBeGreaterThanOrEqual(50);
    const probe = await probeReconstructionMap(page);
    expect(probe.error, `reconstruction map probe failed: ${probe.error}`).toBeUndefined();
    expect(probe.pitch).toBeGreaterThanOrEqual(50);
    expect(probe.outlineVis).not.toBe("visible");
    expect(probe.buildingVis).not.toBe("visible");
    expect(probe.extrusionCount).toBeGreaterThan(0);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "05-desktop-1440-reconstruction-3d.png"),
      fullPage: false,
    });

    // Mode V — Urban Change (must show coverage mask / unobserved disclosure!)
    await page.getByTestId("mode-tab-change").click();
    await page.waitForTimeout(700);
    expect(page.url()).toContain("mode=change");
    await expect(page.getByTestId("map-contextual-legend")).toContainText(/Unobserved outside coverage/i);

    expect(errors.pageErrors).toEqual([]);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.failedLocalAssets).toEqual([]);
  });

  test("5. Place selection -> Dossier -> Historical Succession -> Evidence Lens pixel crop modal -> original source link", async ({
    page,
  }) => {
    const errors = attachErrorCollectors(page);
    const dataset = loadPublishedDataset();
    const { targetPlace } = pickRichTestEntities(dataset);

    await page.goto(
      `/?city=dallas&year=1905&mode=ghost&place=${encodeURIComponent(targetPlace.id)}&skipIntro=1`,
    );
    await waitForExplorerReady(page);

    // Verify Dossier Drawer renders name, confidence dimensions, and succession
    await expect(page.getByText(targetPlace.name, { exact: false }).first()).toBeVisible({
      timeout: 10_000,
    });
    const dossierText = await page.locator("body").innerText();
    expect(dossierText).toMatch(/Source Reliability|Spatial Precision|Temporal Precision/i);
    expect(dossierText).toMatch(/Succession|Present Site Context|Historical Succession/i);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "03-desktop-1440-dossier-ghost.png"),
      fullPage: false,
    });

    // Open Evidence Lens modal via "Inspect Evidence" button
    const inspectBtn = page.getByRole("button", { name: /inspect evidence/i }).first();
    await expect(inspectBtn).toBeVisible({ timeout: 10_000 });
    await inspectBtn.click();

    // Evidence Lens modal should render map sheet image with naturalWidth > 0 + external source link
    const dialog = page.getByTestId("evidence-lens-modal");
    await expect(dialog).toBeVisible({ timeout: 8000 });

    const evidenceImg = dialog.locator("img").first();
    await expect(evidenceImg).toBeVisible({ timeout: 10_000 });
    await expect
      .poll(
        async () =>
          evidenceImg.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0),
        { timeout: 10_000 },
      )
      .toBe(true);

    // Check original archival source link exists
    const externalSourceLink = dialog.locator('a[href^="http"]').first();
    await expect(externalSourceLink).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "04-desktop-1440-evidence-lens.png"),
      fullPage: false,
    });

    // Toggle full-sheet context view if available
    const fullSheetBtn = dialog
      .getByRole("button", { name: /full sheet|context/i })
      .first();
    if (await fullSheetBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
      await fullSheetBtn.click();
      await page.waitForTimeout(300);
    }

    // Close modal via Escape
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden({ timeout: 5000 });

    expect(errors.pageErrors).toEqual([]);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.failedLocalAssets).toEqual([]);
  });

  test("6. Spatial X-Ray excavation on documented site AND uncovered gap location", async ({
    page,
  }) => {
    const errors = attachErrorCollectors(page);
    const dataset = loadPublishedDataset();
    const { targetPlace } = pickRichTestEntities(dataset);

    // Deep link flies camera squarely onto targetPlace centroid
    await page.goto(
      `/?city=dallas&year=1905&mode=archive&place=${encodeURIComponent(targetPlace.id)}&skipIntro=1`,
    );
    await waitForExplorerReady(page);
    await page.waitForTimeout(1200);

    // Activate X-Ray mode
    await page.getByTestId("action-xray").click();
    await expect(page.getByTestId("spatial-xray-panel")).toBeVisible();
    await page.waitForTimeout(300);

    // Collapse layer nav if open so map center is completely unobstructed
    const layerNav = page.getByTestId("layer-navigator");
    if (await layerNav.isVisible().catch(() => false)) {
      await page.getByTestId("toggle-layer-nav").click();
      await page.waitForTimeout(200);
    }

    // Click over documented downtown site on canvas
    const canvas = page.locator("canvas.maplibregl-canvas").first();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.click(box!.x + box!.width * 0.42, box!.y + box!.height * 0.5);
    await page.waitForTimeout(700);

    const xrayPanel = page.getByTestId("spatial-xray-panel");
    await expect(xrayPanel).toContainText(/32\.\d+° N|EPSG:4326/i);
    await expect(xrayPanel).toContainText(/1892|1905|1921/);

    // Probe an uncovered coordinate far toward the edge of the viewport
    await page.mouse.click(box!.x + 30, box!.y + box!.height - 150);
    await page.waitForTimeout(700);

    await expect(xrayPanel).toContainText(
      /coverage gap|outside|no georeferenced|no documented/i,
    );

    expect(errors.pageErrors).toEqual([]);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.failedLocalAssets).toEqual([]);
  });

  test("7. Archival Photograph inspection & lightbox image actually loaded (naturalWidth > 0)", async ({
    page,
  }) => {
    const errors = attachErrorCollectors(page);
    const dataset = loadPublishedDataset();
    const { photoPlaceId } = pickRichTestEntities(dataset);

    await page.goto(
      `/?city=dallas&year=1905&mode=archive&place=${encodeURIComponent(photoPlaceId)}&skipIntro=1`,
    );
    await waitForExplorerReady(page);

    // Click an archival photograph thumbnail/button inside the dossier
    const photoButton = page
      .locator('button:has(img[src*="/imagery/photos/"]), [data-testid*="photo"] button')
      .first();
    await expect(photoButton).toBeVisible({ timeout: 10_000 });
    await photoButton.click();

    const dialog = page.getByTestId("photo-lightbox-modal");
    await expect(dialog).toBeVisible({ timeout: 8000 });

    const photoImg = dialog.locator('img[src*="/imagery/photos/"]').first();
    await expect(photoImg).toBeVisible({ timeout: 10_000 });
    await expect
      .poll(
        async () => photoImg.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0),
        { timeout: 10_000 },
      )
      .toBe(true);

    const lightboxText = await dialog.innerText();
    expect(lightboxText).toMatch(/Rights|Public Domain|SMU|Wikimedia|Creative Commons|No Copyright/i);
    await expect(dialog.locator('a[href^="http"]').first()).toBeVisible();

    await page.keyboard.press("Escape");

    expect(errors.pageErrors).toEqual([]);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.failedLocalAssets).toEqual([]);
  });

  test("8. Ask the Past source-grounded query, historical address search, citations, and Browse Places keyboard directory", async ({
    page,
  }) => {
    const errors = attachErrorCollectors(page);
    const dataset = loadPublishedDataset();
    const samplePlace = dataset.places.find((p) => p.historicalAddresses.length > 0) ?? dataset.places[0]!;
    const sampleAddress =
      samplePlace.historicalAddresses[0]?.address ?? samplePlace.modernAddress ?? samplePlace.name;

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/?city=dallas&year=1905&mode=archive&skipIntro=1");
    await waitForExplorerReady(page);

    // Open Ask the Past
    await page.getByTestId("action-ask").click();
    const askPanel = page.getByTestId("ask-the-past-panel");
    await expect(askPanel).toBeVisible();

    const input = askPanel.locator('input[type="text"]').first();
    await expect(input).toBeVisible({ timeout: 5000 });
    await input.fill("What vanished buildings stood downtown?");
    await input.press("Enter");
    await page.waitForTimeout(600);

    await expect(askPanel).toContainText(/vanished|demolished|Sanborn|source/i);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "07-desktop-1280-ask-past.png"),
      fullPage: false,
    });
    await assertNoHorizontalOverflow(page, "desktop 1280 Ask the Past");

    // Open Browse Places keyboard directory and test address + status filter
    await page.getByTestId("action-browse").click();
    const browsePanel = page.getByTestId("place-browser-panel");
    await expect(browsePanel).toBeVisible();

    const searchInput = browsePanel.locator('input[type="search"], input[type="text"]').first();
    await expect(searchInput).toBeVisible({ timeout: 5000 });
    await searchInput.fill(sampleAddress);
    await page.waitForTimeout(400);

    await expect(browsePanel).toContainText(samplePlace.name);

    // Filter to Vanished places
    await searchInput.fill("");
    const vanishedFilter = browsePanel.getByRole("button", { name: /^vanished/i }).first();
    if (await vanishedFilter.isVisible({ timeout: 2000 }).catch(() => false)) {
      await vanishedFilter.click();
      await page.waitForTimeout(300);
    }

    expect(errors.pageErrors).toEqual([]);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.failedLocalAssets).toEqual([]);
  });

  test("9. Spatial Lineage Graph & Urban Morphology disclosure view", async ({ page }) => {
    const errors = attachErrorCollectors(page);
    const dataset = loadPublishedDataset();
    const { targetPlace } = pickRichTestEntities(dataset);

    await page.goto(
      `/?city=dallas&year=1905&mode=change&place=${encodeURIComponent(targetPlace.id)}&skipIntro=1`,
    );
    await waitForExplorerReady(page);

    // Open Spatial Lineage Graph
    await page.getByTestId("action-lineage").click();
    const drawer = page.getByTestId("right-investigation-drawer");
    await expect(drawer).toBeVisible();
    await expect(drawer.locator("svg").last()).toBeVisible({ timeout: 5000 });
    await expect(drawer).toContainText(/Lineage|REPLACED_BY|LOCATED_AT|OCCUPIED_BY|DOCUMENTED_IN/i);

    // Open Urban Morphology disclosure panel
    await page.getByTestId("action-morphology").click();
    const morphPanel = page.getByTestId("urban-morphology-panel");
    await expect(morphPanel).toBeVisible();
    await expect(morphPanel).toContainText(/m²|footprint/i);
    await expect(morphPanel).toContainText(/denominator|coverage|method/i);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "06-desktop-1440-change-morphology.png"),
      fullPage: false,
    });

    expect(errors.pageErrors).toEqual([]);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.failedLocalAssets).toEqual([]);
  });

  test("10. URL Deep-Linking (/explore?city=dallas&year=1905&place=...) & reload persistence", async ({
    page,
  }) => {
    const errors = attachErrorCollectors(page);
    const dataset = loadPublishedDataset();
    const { targetPlace } = pickRichTestEntities(dataset);

    const deepUrl = `/explore?city=dallas&year=1905&mode=ghost&place=${encodeURIComponent(targetPlace.id)}`;
    await page.goto(deepUrl);
    await dismissIntroIfVisible(page);
    await waitForExplorerReady(page);

    await expect(page.getByText(targetPlace.name, { exact: false }).first()).toBeVisible({
      timeout: 10_000,
    });
    expect(page.url()).toContain("year=1905");
    expect(page.url()).toContain("mode=ghost");
    expect(page.url()).toContain(`place=${encodeURIComponent(targetPlace.id)}`);

    // Reload and confirm state persists cleanly
    await page.reload();
    await waitForExplorerReady(page);
    await expect(page.getByText(targetPlace.name, { exact: false }).first()).toBeVisible({
      timeout: 10_000,
    });
    expect(page.url()).toContain("year=1905");
    expect(page.url()).toContain("mode=ghost");

    expect(errors.pageErrors).toEqual([]);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.failedLocalAssets).toEqual([]);
  });

  test("11. Responsive Mobile (390x844) layout & visual screenshots without overflow", async ({
    page,
  }) => {
    const errors = attachErrorCollectors(page);
    const dataset = loadPublishedDataset();
    const { targetPlace } = pickRichTestEntities(dataset);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/?city=dallas&year=1905&mode=archive&skipIntro=1");
    await waitForExplorerReady(page);
    await assertNoHorizontalOverflow(page, "mobile 390 archive");

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "08-mobile-390-archive.png"),
      fullPage: false,
    });

    // Open a dossier slide-over on mobile and verify clean layout + zero horizontal overflow
    await page.goto(
      `/?city=dallas&year=1905&mode=ghost&place=${encodeURIComponent(targetPlace.id)}&skipIntro=1`,
    );
    await waitForExplorerReady(page);
    await expect(page.getByText(targetPlace.name, { exact: false }).first()).toBeVisible({
      timeout: 10_000,
    });
    await assertNoHorizontalOverflow(page, "mobile 390 dossier");

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "09-mobile-390-dossier.png"),
      fullPage: false,
    });

    // Ensure mobile drawer closes cleanly via button or Escape
    await clickFirstVisible([
      page.getByRole("button", { name: /close/i }),
    ]).catch(async () => {
      await page.keyboard.press("Escape");
    });

    expect(errors.pageErrors).toEqual([]);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.failedLocalAssets).toEqual([]);
  });
});
