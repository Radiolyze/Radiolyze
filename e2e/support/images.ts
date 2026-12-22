import { expect, type Locator, type Page } from "@playwright/test";
import { qidoInstanceRecord, type SeriesFixture } from "./fixtures";

/**
 * Decodable images for the specs that look at the viewer itself: metadata
 * providers, viewport geometry and tools then run for real.
 */
export interface ImageFixture {
  columns: number;
  rows: number;
  spacingMm: number;
  pixel: (column: number, row: number) => number;
}

const metadata = (
  series: SeriesFixture,
  { columns, rows, spacingMm }: ImageFixture,
  index: number,
) => ({
  ...qidoInstanceRecord(series.instanceUids[index], index + 1),
  "00080060": { vr: "CS", Value: [series.modality] },
  "0020000E": { vr: "UI", Value: [series.uid] },
  "00200032": { vr: "DS", Value: [-90, -110, 40 + index] },
  "00200037": { vr: "DS", Value: [1, 0, 0, 0, 1, 0] },
  "00200052": { vr: "UI", Value: ["1.2.826.0.1.3680043.8.498.99"] },
  "00280002": { vr: "US", Value: [1] },
  "00280004": { vr: "CS", Value: ["MONOCHROME2"] },
  "00280010": { vr: "US", Value: [rows] },
  "00280011": { vr: "US", Value: [columns] },
  "00280030": { vr: "DS", Value: [spacingMm, spacingMm] },
  "00280100": { vr: "US", Value: [16] },
  "00280101": { vr: "US", Value: [16] },
  "00280102": { vr: "US", Value: [15] },
  "00280103": { vr: "US", Value: [0] },
});

/** The frame as WADO-RS sends it: a multipart body with raw little-endian pixels. */
const frameBody = ({ columns, rows, pixel }: ImageFixture) => {
  const pixels = Buffer.alloc(columns * rows * 2);
  for (let index = 0; index < columns * rows; index += 1) {
    pixels.writeUInt16LE(pixel(index % columns, Math.floor(index / columns)), index * 2);
  }
  return Buffer.concat([
    Buffer.from(
      "--frame\r\nContent-Type: application/octet-stream; transfer-syntax=1.2.840.10008.1.2.1\r\n\r\n",
    ),
    pixels,
    Buffer.from("\r\n--frame--\r\n"),
  ]);
};

/** Serves `image` for every instance of the series. Call after `mockWorkflowBackend`. */
export const serveImages = async (page: Page, series: SeriesFixture, image: ImageFixture) => {
  const body = frameBody(image);
  for (const [index, uid] of series.instanceUids.entries()) {
    await page.route(
      (url) => url.pathname.endsWith(`/instances/${uid}/metadata`),
      (route) => route.fulfill({ json: [metadata(series, image, index)] }),
    );
    await page.route(
      (url) => url.pathname.endsWith(`/instances/${uid}/frames/1`),
      (route) =>
        route.fulfill({
          contentType: 'multipart/related; type="application/octet-stream"; boundary=frame',
          body,
        }),
    );
  }
};

/** Waits until the viewer shows an image. Having loaded it is not enough for the tools. */
export const waitForImage = (canvas: Locator) =>
  expect
    .poll(
      () =>
        canvas.evaluate((element: HTMLCanvasElement) => {
          const context = element.getContext("2d")!;
          const [x, y] = [Math.floor(element.width / 2), Math.floor(element.height / 2)];
          return context.getImageData(x, y, 1, 1).data[0];
        }),
      { timeout: 30_000 },
    )
    .toBeGreaterThan(0);

export const drag = async (page: Page, from: [number, number], to: [number, number]) => {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
  await page.mouse.move(...to, { steps: 4 });
  await page.mouse.up();
};
