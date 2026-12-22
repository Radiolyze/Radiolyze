import { test, expect, type Page } from "@playwright/test";
import { STUDY_CT } from "./support/fixtures";
import { drag, serveImages } from "./support/images";
import { mockWorkflowBackend, pinEnglishLocale } from "./support/mockBackend";
import { viewer, waitForWorkspace } from "./support/workspace";

/**
 * Lengths on a real, decoded image.
 *
 * Everything between the DICOM header and the number on screen runs for real
 * here: metadata providers, viewport geometry and tools. It is the only test
 * that notices if the pixel spacing gets lost on the way.
 */

const SIZE = 256;
const SPACING_MM = 0.7;

const openImage = async (page: Page) => {
  await pinEnglishLocale(page);
  await mockWorkflowBackend(page);
  await serveImages(page, STUDY_CT.series[0], {
    columns: SIZE,
    rows: SIZE,
    spacingMm: SPACING_MM,
    pixel: (column, row) => column + row,
  });
  const frame = page.waitForResponse((response) => response.url().includes("/frames/1"));
  await page.goto("/");
  await waitForWorkspace(page);
  await frame;

  const canvas = viewer(page).locator("canvas").first();
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  // The square image is fitted to the shorter side of the viewport.
  return { box, screenPixelsPerImagePixel: Math.min(box.width, box.height) / SIZE };
};

test("a measured length uses the pixel spacing from the DICOM header", async ({ page }) => {
  const { box, screenPixelsPerImagePixel } = await openImage(page);
  const centre = [box.x + box.width / 2, box.y + box.height / 2];
  const imagePixels = 100;
  const half = (imagePixels * screenPixelsPerImagePixel) / 2;

  await page.keyboard.press("m");
  await drag(page, [centre[0] - half, centre[1]], [centre[0] + half, centre[1]]);

  // The label follows the drag with a delay, so wait for it to settle.
  const label = viewer(page).getByText(/^[\d.]+ mm$/);
  await expect
    .poll(async () => Math.abs(parseFloat((await label.textContent())!) - imagePixels * SPACING_MM))
    .toBeLessThan(1);
});
