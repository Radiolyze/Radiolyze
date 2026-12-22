import { test, expect, type Page } from "@playwright/test";
import { STUDY_CR, STUDY_CT, reportIdForStudy } from "./support/fixtures";
import { mockWorkflowBackend, pinEnglishLocale } from "./support/mockBackend";
import { reportPanel } from "./support/workspace";

const ready = (impression: string) => ({
  status: "draft",
  qa_status: "pass",
  findings_text: "Heart size normal, lungs clear.",
  impression_text: impression,
});

const selectAll = (page: Page) => page.getByRole("checkbox").first().click();

test("several reports are only signed after they were opened", async ({ page }) => {
  await pinEnglishLocale(page);
  await page.addInitScript(() =>
    window.localStorage.setItem(
      "radiolyze-auth-user",
      JSON.stringify({ id: "u-1", username: "dr.doe", role: "radiologist" }),
    ),
  );
  const backend = await mockWorkflowBackend(page, {
    sessionUser: "dr.doe",
    reportOverrides: {
      [reportIdForStudy(STUDY_CT)]: ready("CT without findings."),
      [reportIdForStudy(STUDY_CR)]: ready("X-ray without findings."),
    },
  });

  await page.goto("/batch");
  await expect(page.getByText("Not opened yet")).toHaveCount(2, { timeout: 30_000 });
  await selectAll(page);
  await expect(page.getByRole("button", { name: "Approve (0)" })).toBeDisabled();

  await page
    .getByRole("row", { name: new RegExp(STUDY_CR.patientDisplayName) })
    .getByRole("link", { name: "Open" })
    .click();
  await expect(reportPanel(page).getByText("X-ray without findings.")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => backend.calls.views.length).toBeGreaterThan(0);

  // Within the app, so that the list still comes from the cache first.
  await page.goBack();
  await expect(page.getByText("Not opened yet")).toHaveCount(1);
  await selectAll(page);
  await page.getByRole("button", { name: "Approve (1)" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("listitem")).toContainText([STUDY_CR.patientDisplayName]);
  await expect(dialog).toContainText("1 report is left out");
  await dialog.getByRole("button", { name: "Approve" }).click();

  await expect
    .poll(() => backend.reports.get(reportIdForStudy(STUDY_CR))?.status)
    .toBe("finalized");
  expect(backend.reports.get(reportIdForStudy(STUDY_CT))?.status).toBe("draft");
  expect(backend.calls.finalize).toHaveLength(1);
});
