import { test, expect, type Page } from "@playwright/test";
import { STUDY_CR, STUDY_CT, reportIdForStudy } from "./support/fixtures";
import { mockWorkflowBackend, pinEnglishLocale } from "./support/mockBackend";
import { AI_TIMEOUT, queueItem, reportPanel, waitForWorkspace } from "./support/workspace";

/**
 * What must never happen to a report: a correction that gets lost, text that
 * ends up with another patient, and a signed text that changes.
 */

const CT_REPORT = reportIdForStudy(STUDY_CT);
const CR_REPORT = reportIdForStudy(STUDY_CR);

const drafted = {
  [CT_REPORT]: {
    status: "draft",
    findings_text: "Nodule in the right lung.",
    impression_text: "Nodule on the left.",
  },
};

const editButton = (page: Page, which: "Findings" | "Impression") =>
  reportPanel(page)
    .getByRole("button", { name: /^(Edit|Save)$/ })
    .nth(which === "Findings" ? 0 : 1);

const editText = async (page: Page, which: "Findings" | "Impression", text: string) => {
  await editButton(page, which).click();
  await reportPanel(page).getByRole("textbox", { name: which }).fill(text);
};

const openPatient = async (page: Page, study: typeof STUDY_CT) => {
  await queueItem(page, study.patientDisplayName).click();
};

const approve = async (page: Page) => {
  await reportPanel(page).getByRole("button", { name: "Approve & Finalize" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  return dialog;
};

test.beforeEach(async ({ page }) => {
  await pinEnglishLocale(page);
});

test("a corrected impression is saved before the report is signed", async ({ page }) => {
  const backend = await mockWorkflowBackend(page, { reportOverrides: drafted });
  await page.goto("/");
  await waitForWorkspace(page);

  await editText(page, "Impression", "Nodule on the right.");
  await expect(page.getByTestId("unsaved-notice")).toContainText("Impression");

  const dialog = await approve(page);
  await dialog.getByLabel("Signature").fill("Dr. Jane Doe");
  await dialog.getByRole("button", { name: "Approve & Finalize" }).click();
  await expect(reportPanel(page).getByTestId("impression-finalized-notice")).toBeVisible();

  expect(backend.calls.reportPatch[0].body?.impression_text).toBe("Nodule on the right.");
  expect(backend.calls.finalize[0].ifMatch).not.toBe(backend.calls.reportPatch[0].ifMatch);
  expect(backend.reports.get(CT_REPORT)).toMatchObject({
    status: "finalized",
    impression_text: "Nodule on the right.",
  });
});

test("a signed report can only be supplemented", async ({ page }) => {
  await page.addInitScript(() =>
    window.localStorage.setItem(
      "radiolyze-auth-user",
      JSON.stringify({ id: "u-1", username: "dr.doe", role: "radiologist" }),
    ),
  );
  const backend = await mockWorkflowBackend(page, {
    reportOverrides: drafted,
    sessionUser: "dr.doe",
  });
  await page.goto("/");
  await waitForWorkspace(page);

  // Ctrl+Enter asks first, and the login decides who signs.
  await page.keyboard.press("Control+Enter");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("You are signing as dr.doe.");
  await expect(dialog).toContainText(STUDY_CT.patientDisplayName);
  await expect(dialog).toContainText("Nodule on the left.");
  await expect(dialog.getByLabel("Signature")).toHaveCount(0);
  expect(backend.calls.finalize).toHaveLength(0);
  await dialog.getByRole("button", { name: "Approve & Finalize" }).click();
  await expect(reportPanel(page).getByTestId("impression-finalized-notice")).toContainText(
    "dr.doe",
  );

  await expect(editButton(page, "Findings")).toBeDisabled();
  await expect(editButton(page, "Impression")).toBeDisabled();
  await expect(reportPanel(page).getByRole("button", { name: "AI Analysis" })).toBeDisabled();
  await expect(reportPanel(page).getByRole("button", { name: "Generate" })).toBeDisabled();

  await reportPanel(page).getByRole("textbox", { name: "Addendum" }).fill("Right, not left.");
  await reportPanel(page).getByRole("button", { name: "Sign addendum" }).click();

  const addenda = reportPanel(page).getByRole("region", { name: "Addenda" });
  await expect(addenda.getByRole("article")).toContainText(["Right, not left."]);
  await expect(addenda.getByRole("article")).toContainText(["dr.doe"]);
  expect(backend.reports.get(CT_REPORT)?.impression_text).toBe("Nodule on the left.");
  expect(backend.calls.reportPatch).toHaveLength(0);
});

test("an AI result goes to the patient it was made for", async ({ page }) => {
  const summary = "Small left pleural effusion.";
  const backend = await mockWorkflowBackend(page, {
    reportOverrides: {
      [CR_REPORT]: { findings_text: "Prior draft for the second study." },
    },
    inference: { summary, statuses: ["started", "started", "finished"] },
  });
  await page.goto("/");
  await waitForWorkspace(page);

  await reportPanel(page).getByRole("button", { name: "AI Analysis" }).click();
  await expect.poll(() => backend.calls.inferenceQueue.length).toBe(1);
  await openPatient(page, STUDY_CR);
  await expect(reportPanel(page).getByText("Prior draft for the second study.")).toBeVisible();

  await expect.poll(() => backend.calls.qaCheck.length, { timeout: AI_TIMEOUT }).toBe(1);
  expect(backend.calls.qaCheck[0].body?.report_id).toBe(CT_REPORT);
  await expect(reportPanel(page).getByText("Prior draft for the second study.")).toBeVisible();
  await expect(reportPanel(page).getByText(summary)).toHaveCount(0);

  await openPatient(page, STUDY_CT);
  await expect(reportPanel(page).getByText(summary).first()).toBeVisible();
  await expect(page.getByTestId("unsaved-notice")).toBeVisible();
  expect(backend.reports.get(CR_REPORT)?.findings_text).toBe("Prior draft for the second study.");
});

test("a change made elsewhere is shown instead of being overwritten", async ({ page }) => {
  const backend = await mockWorkflowBackend(page, { reportOverrides: drafted });
  await page.goto("/");
  await waitForWorkspace(page);

  await editText(page, "Findings", "My text.");
  const stored = backend.reports.get(CT_REPORT)!;
  backend.reports.set(CT_REPORT, {
    ...stored,
    findings_text: "Text by a colleague.",
    updated_at: "2026-07-21T10:59:00+00:00",
  });
  await editButton(page, "Findings").click();

  const notice = reportPanel(page).getByRole("alert");
  await expect(notice).toContainText("The report was changed elsewhere");
  await expect(notice).toContainText("Text by a colleague.");
  await expect(reportPanel(page).getByRole("textbox", { name: "Findings" })).toHaveValue(
    "My text.",
  );
  expect(backend.reports.get(CT_REPORT)?.findings_text).toBe("Text by a colleague.");

  await notice.getByRole("button", { name: "Keep my text" }).click();
  await editButton(page, "Findings").click();
  await expect.poll(() => backend.reports.get(CT_REPORT)?.findings_text).toBe("My text.");
  await expect(notice).toHaveCount(0);
});

test("the AI neither starts by itself nor replaces what was written", async ({ page }) => {
  const summary = "Small left pleural effusion.";
  const findings = "Clear lungs, normal heart size, no effusion, no pneumothorax.";
  const backend = await mockWorkflowBackend(page, {
    reportOverrides: { [CT_REPORT]: { status: "draft", findings_text: findings } },
    inference: { summary },
  });
  await page.goto("/");
  await waitForWorkspace(page);

  await expect(reportPanel(page).getByText("No impression yet.")).toBeVisible();
  // Longer than the two seconds after which it used to start.
  await page.waitForTimeout(3_000);
  expect(backend.calls.inferenceQueue).toHaveLength(0);

  await editText(page, "Impression", "Normal chest.");
  await reportPanel(page).getByRole("button", { name: "AI Analysis" }).click();
  await expect(page.getByText("Your text was not replaced.")).toBeVisible({ timeout: AI_TIMEOUT });
  await expect(reportPanel(page).getByText(findings)).toBeVisible();
  const impression = reportPanel(page).getByRole("textbox", { name: "Impression" });
  await expect(impression).toHaveValue("Normal chest.");

  await reportPanel(page).getByRole("button", { name: "Replace impression" }).click();
  await expect(impression).toHaveValue(summary);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(impression).toHaveValue("Normal chest.");

  await reportPanel(page).getByRole("button", { name: "Insert into findings" }).click();
  await editButton(page, "Impression").click();
  await expect
    .poll(() => backend.reports.get(CT_REPORT))
    .toMatchObject({
      findings_text: `${findings}\n\n${summary}`,
      impression_text: "Normal chest.",
    });
});

test("a critical finding is acknowledged before the report is signed", async ({ page }) => {
  const backend = await mockWorkflowBackend(page, {
    reportOverrides: drafted,
    criticalWord: "Pneumothorax",
  });
  await page.goto("/");
  await waitForWorkspace(page);

  // Signing saves the correction first, so only then the backend sees it.
  await editText(page, "Impression", "Pneumothorax on the right.");
  const approval = await approve(page);
  await approval.getByLabel("Signature").fill("Dr. Jane Doe");
  await approval.getByRole("button", { name: "Approve & Finalize" }).click();

  const warning = reportPanel(page).getByTestId("critical-findings");
  await expect(warning).toContainText("1 critical finding");
  await expect(page.getByText("acknowledge the critical findings first")).toBeVisible();
  const approveButton = reportPanel(page).getByRole("button", { name: "Approve & Finalize" });
  await expect(approveButton).toBeDisabled();
  expect(backend.reports.get(CT_REPORT)?.status).toBe("draft");

  // It stays with its patient.
  await openPatient(page, STUDY_CR);
  await expect(warning).toHaveCount(0);
  await openPatient(page, STUDY_CT);

  await warning.getByRole("button", { name: "Acknowledge: Pneumothorax" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByLabel("Signature").fill("Dr. Jane Doe");
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(reportPanel(page)).toContainText("Pneumothorax: acknowledged by Dr. Jane Doe");
  await expect(warning).toHaveCount(0);

  await expect(approveButton).toBeEnabled();
  const second = await approve(page);
  await second.getByLabel("Signature").fill("Dr. Jane Doe");
  await second.getByRole("button", { name: "Approve & Finalize" }).click();
  await expect(reportPanel(page).getByTestId("impression-finalized-notice")).toBeVisible();
});
