import { test, expect, type Page } from "@playwright/test";
import { STUDY_CR, STUDY_CT, type StudyFixture } from "./support/fixtures";
import { drag, serveImages } from "./support/images";
import { mockWorkflowBackend, pinEnglishLocale } from "./support/mockBackend";
import { AI_TIMEOUT, viewer } from "./support/workspace";

/** AI boxes and linked scrolling on real, decoded images. */

const COLUMNS = 240;
const ROWS = 320;
/** A bright patch in every image, and the box the AI returns around it. */
const PATCH = { left: 60, top: 40, right: 120, bottom: 160 };
const BOX = [
  (PATCH.top / ROWS) * 1000,
  (PATCH.left / COLUMNS) * 1000,
  (PATCH.bottom / ROWS) * 1000,
  (PATCH.right / COLUMNS) * 1000,
];
const IMAGE = {
  columns: COLUMNS,
  rows: ROWS,
  spacingMm: 0.5,
  pixel: (column: number, row: number) =>
    column >= PATCH.left && column < PATCH.right && row >= PATCH.top && row < PATCH.bottom
      ? 1000
      : 100,
};

const study = (base: StudyFixture, images: number, over: Partial<StudyFixture> = {}) => {
  const uid = over.uid ?? base.uid;
  return {
    ...base,
    ...over,
    series: [
      {
        ...base.series[0],
        uid: `${uid}.1`,
        instanceUids: Array.from({ length: images }, (_, index) => `${uid}.1.${index + 1}`),
      },
    ],
  };
};

const open = async (page: Page, studies: StudyFixture[]) => {
  await pinEnglishLocale(page);
  await mockWorkflowBackend(page, { studies });
  for (const { series } of studies) await serveImages(page, series[0], IMAGE);
  await page.goto("/");
  await expect(counter(page)).toHaveText(`Im: 1/${studies[0].series[0].instanceUids.length}`, {
    timeout: 30_000,
  });
  await expect.poll(async () => (await brightPatch(page)).width).toBeGreaterThan(10);
};

const counter = (page: Page, side = 0) =>
  viewer(page)
    .getByText(/^Im: \d+\/\d+$/)
    .nth(side);
const overlay = (page: Page) => viewer(page).getByRole("img", { name: /AI finding/ });
const canvas = (page: Page, side = 0) => viewer(page).locator("canvas").nth(side);

/** Where the bright patch is on screen, read from the pixels of the canvas. */
const brightPatch = (page: Page, side = 0) =>
  canvas(page, side).evaluate((element: HTMLCanvasElement) => {
    const { width, height } = element;
    const { data } = element.getContext("2d")!.getImageData(0, 0, width, height);
    let [left, top, right, bottom] = [width, height, 0, 0];
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (data[(y * width + x) * 4] < 200) continue;
        [left, right] = [Math.min(left, x), Math.max(right, x + 1)];
        [top, bottom] = [Math.min(top, y), Math.max(bottom, y + 1)];
      }
    }
    const place = element.getBoundingClientRect();
    const scale = place.width / width;
    return {
      x: place.x + left * scale,
      y: place.y + top * scale,
      width: Math.max(0, right - left) * scale,
      height: Math.max(0, bottom - top) * scale,
    };
  });

const expectBoxOnPatch = async (page: Page) => {
  await expect
    .poll(async () => {
      const box = (await overlay(page).locator("g > rect").first().boundingBox())!;
      const patch = await brightPatch(page);
      return Math.max(
        Math.abs(box.x - patch.x),
        Math.abs(box.y - patch.y),
        Math.abs(box.width - patch.width),
        Math.abs(box.height - patch.height),
      );
    })
    .toBeLessThan(5);
};

const centreOf = async (page: Page, side = 0): Promise<[number, number]> => {
  const box = (await canvas(page, side).boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2];
};

test("an AI box is only on the image it was made for, and stays on the finding", async ({
  page,
}) => {
  await open(page, [study(STUDY_CR, 3)]);
  await page.route("**/api/v1/inference/localize", (route) =>
    route.fulfill({ json: { job_id: "localize-1", status: "queued" } }),
  );
  await page.route("**/api/v1/inference/status/localize-1", (route) =>
    route.fulfill({
      json: {
        job_id: "localize-1",
        status: "finished",
        result: { findings: [{ box_2d: BOX, label: "Opacity", category: "pathological" }] },
      },
    }),
  );
  await page.keyboard.press("ArrowDown");
  await expect(counter(page)).toHaveText("Im: 2/3");

  await page.getByRole("button", { name: /Analyze frame/i }).click();
  await expect(overlay(page)).toBeVisible({ timeout: AI_TIMEOUT });
  await expectBoxOnPatch(page);

  const [x, y] = await centreOf(page);
  await page.keyboard.press("p");
  await drag(page, [x, y], [x + 70, y + 40]);
  await expectBoxOnPatch(page);
  const before = (await brightPatch(page)).width;
  await page.keyboard.press("z");
  await drag(page, [x, y], [x, y + 40]);
  await expect.poll(async () => (await brightPatch(page)).width).not.toBeCloseTo(before, 0);
  await expectBoxOnPatch(page);

  await page.keyboard.press("ArrowDown");
  await expect(counter(page)).toHaveText("Im: 3/3");
  await expect(overlay(page)).toHaveCount(0);
  await page.keyboard.press("ArrowUp");
  await expect(overlay(page)).toBeVisible();
});

test("a window setting does not go back to the first image", async ({ page }) => {
  await open(page, [study(STUDY_CR, 3)]);
  await page.keyboard.press("ArrowDown");
  await expect(counter(page)).toHaveText("Im: 2/3");

  await viewer(page).getByRole("combobox").click();
  await page.getByRole("option").nth(1).click();
  // Also waits out the delay after which the setting is saved.
  await page.waitForTimeout(1_000);
  await expect(counter(page)).toHaveText("Im: 2/3");
});

test("two studies scroll together, whichever one is scrolled", async ({ page }) => {
  const prior = { uid: `${STUDY_CT.uid}9`, studyDate: "20250110", accessionNumber: "ACC-OLD" };
  await open(page, [study(STUDY_CT, 9), study(STUDY_CT, 5, prior)]);
  await viewer(page)
    .getByRole("button", { name: /Enable comparison/ })
    .click();
  await expect(counter(page, 0)).toHaveText("Im: 1/9");
  await expect(counter(page, 1)).toHaveText("Im: 1/5");
  await expect.poll(async () => (await brightPatch(page, 1)).width).toBeGreaterThan(10);

  for (let step = 0; step < 4; step += 1) await page.keyboard.press("ArrowDown");
  await expect(counter(page, 0)).toHaveText("Im: 5/9");
  await expect(counter(page, 1)).toHaveText("Im: 3/5");

  await page.mouse.move(...(await centreOf(page, 1)));
  await page.mouse.wheel(0, 100);
  await expect(counter(page, 1)).toHaveText("Im: 4/5");
  await expect(counter(page, 0)).toHaveText("Im: 7/9");

  // Zoom and position follow as well once they are switched on.
  await viewer(page).getByRole("button", { name: "Sync" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Zoom" }).click();
  await page.keyboard.press("Escape");
  await viewer(page).getByRole("button", { name: "Sync" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Position" }).click();
  await page.keyboard.press("Escape");
  const offset = async () => {
    const [left, right] = [await brightPatch(page, 0), await brightPatch(page, 1)];
    const [a, b] = [await centreOf(page, 0), await centreOf(page, 1)];
    return Math.max(
      Math.abs(left.x - a[0] - (right.x - b[0])),
      Math.abs(left.y - a[1] - (right.y - b[1])),
      Math.abs(left.width - right.width),
    );
  };
  const [x, y] = await centreOf(page, 0);
  const start = await brightPatch(page, 1);
  await page.keyboard.press("p");
  await drag(page, [x, y], [x + 50, y + 30]);
  await expect.poll(async () => (await brightPatch(page, 1)).x - start.x).toBeGreaterThan(30);
  await expect.poll(offset).toBeLessThan(4);
  await page.keyboard.press("z");
  await drag(page, [x, y], [x, y + 40]);
  await expect.poll(async () => (await brightPatch(page, 1)).width).not.toBeCloseTo(start.width, 0);
  await expect.poll(offset).toBeLessThan(4);
});
