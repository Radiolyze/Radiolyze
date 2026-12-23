import { expect, test } from "@playwright/test";
import { waitForImage } from "./support/images";
import { queueItem, viewer } from "./support/workspace";

/**
 * The built app with a real backend and PACS; nothing is mocked. Run by
 * scripts/tests/production.sh, which starts them and uploads the study.
 */
test.skip(!process.env.E2E_PRODUCTION, "needs scripts/tests/production.sh");

test("a user logs in and sees an image", async ({ page }) => {
  // The build decodes images in web workers, which browsers refuse unless the
  // web server sends the right headers.
  const problems: string[] = [];
  page.on("console", (message) => {
    const { url } = message.location();
    // Asked for a report that does not exist yet, the app then creates it.
    if (message.type() !== "error" || url.includes("/api/v1/reports/report-")) return;
    problems.push(`${message.text()} ${url}`);
  });
  const socket = page.waitForEvent("websocket", (ws) => ws.url().includes("/api/v1/ws"));

  await page.goto("/login");
  await page.locator("input").first().fill("chief");
  await page.locator('input[type="password"]').fill("a-long-password");
  await page.locator('button[type="submit"]').click();

  await expect(queueItem(page, "Test")).toBeVisible({ timeout: 30_000 });
  await waitForImage(viewer(page).locator("canvas").first());
  expect((await socket).url()).toMatch(/^wss:/);
  expect(problems).toEqual([]);
});
