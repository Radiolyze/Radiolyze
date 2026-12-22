import { test, expect, type Page } from "@playwright/test";
import { STUDY_CT, qidoInstanceRecord } from "./support/fixtures";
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
const INSTANCE_UID = STUDY_CT.series[0].instanceUids[0];

const imageMetadata = {
  ...qidoInstanceRecord(INSTANCE_UID, 1),
  "00080060": { vr: "CS", Value: ["CT"] },
  "0020000E": { vr: "UI", Value: [STUDY_CT.series[0].uid] },
  "00200032": { vr: "DS", Value: [-90, -110, 40] },
  "00200037": { vr: "DS", Value: [1, 0, 0, 0, 1, 0] },
  "00200052": { vr: "UI", Value: ["1.2.826.0.1.3680043.8.498.99"] },
  "00280002": { vr: "US", Value: [1] },
  "00280004": { vr: "CS", Value: ["MONOCHROME2"] },
  "00280010": { vr: "US", Value: [SIZE] },
  "00280011": { vr: "US", Value: [SIZE] },
  "00280030": { vr: "DS", Value: [SPACING_MM, SPACING_MM] },
  "00280100": { vr: "US", Value: [16] },
  "00280101": { vr: "US", Value: [16] },
  "00280102": { vr: "US", Value: [15] },
  "00280103": { vr: "US", Value: [0] },
};

/** The frame as WADO-RS sends it: a multipart body with raw little-endian pixels. */
const frameBody = () => {
  const pixels = Buffer.alloc(SIZE * SIZE * 2);
  for (let index = 0; index < SIZE * SIZE; index += 1) {
    pixels.writeUInt16LE((index % SIZE) + Math.floor(index / SIZE), index * 2);
  }
  return Buffer.concat([
    Buffer.from(
      "--frame\r\nContent-Type: application/octet-stream; transfer-syntax=1.2.840.10008.1.2.1\r\n\r\n",
    ),
    pixels,
    Buffer.from("\r\n--frame--\r\n"),
  ]);
};

const openImage = async (page: Page) => {
  await pinEnglishLocale(page);
  await mockWorkflowBackend(page);
  const instancePath = `/instances/${INSTANCE_UID}`;
  await page.route(
    (url) => url.pathname.endsWith(`${instancePath}/metadata`),
    (route) => route.fulfill({ json: [imageMetadata] }),
  );
  const frame = page.waitForResponse((response) => response.url().includes("/frames/1"));
  await page.route(
    (url) => url.pathname.endsWith(`${instancePath}/frames/1`),
    (route) =>
      route.fulfill({
        contentType: 'multipart/related; type="application/octet-stream"; boundary=frame',
        body: frameBody(),
      }),
  );
  await page.goto("/");
  await waitForWorkspace(page);
  await frame;

  const canvas = viewer(page).locator("canvas").first();
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  // The square image is fitted to the shorter side of the viewport.
  return { box, screenPixelsPerImagePixel: Math.min(box.width, box.height) / SIZE };
};

const drag = async (page: Page, from: [number, number], to: [number, number]) => {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
  await page.mouse.move(...to, { steps: 4 });
  await page.mouse.up();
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
