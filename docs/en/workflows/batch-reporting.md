# Batch Reporting Workflow

**Best for:** Working through many reports and approving several at once

---

## When to Use This Workflow

Use Batch Reporting when:

- You want to see which reports are still open
- You are looking for a report by patient or accession number
- You have reviewed several routine reports and want to sign them together

---

## Accessing the Batch Dashboard

Click the grid icon at the top right (**Batch Reporting**) or open `/batch`. The page shows:

- Figures above the list: total, pending, drafts, approved, average turnaround, QA issues
- A search field and filters for status and modality
- The reports, newest first

The list holds the newest 200 reports. If there are more, a note says that older ones are missing from the list and the figures. A report exists once its study has appeared in somebody's worklist.

---

## Step-by-Step

### 1. Find the Report

| Column | Meaning |
|---|---|
| Patient | Name and patient ID |
| Accession | Accession number |
| Study | Description, modality, study date |
| Status | Pending, In Progress, Draft, Approved, Finalized |
| QA | Result of the checks for the saved text |
| Priority | Always "Normal" at present; the PACS priority is not read |
| *(no title)* | Who approved the report |
| TAT | Minutes between creation and last change |

Filter by the status **Draft** to see what is waiting for approval. The columns cannot be sorted.

---

### 2. Open a Report

Click **Open** in the row to go to the report workspace. The DICOM viewer and reporting panels load.

The AI does not run in advance. Start it in the workspace if you want a draft.

---

### 3. Review

1. **Look at the images** and compare them with the text.
2. **Correct if needed** — click **Edit**, then save.
3. **Check QA** and acknowledge critical findings.

!!! warning "Speed does not reduce responsibility"
    Every report must be reviewed. Do not approve a report you have not read. An AI draft can be wrong.

---

### 4. Approve

Approve in the workspace (`Ctrl + Enter`, then confirm), or go back to the batch page and approve several reports together.

---

## Bulk Actions

Tick reports at the left of each row, then:

- **Approve** — signs the selected drafts whose QA result is "Passed" and that you have opened in their current version. The dialog lists them and names the signer. The others are left out; "Not opened yet" marks those you still have to open. A report with an unacknowledged critical finding or a failed check is refused
- **Export** — downloads the selected reports as DICOM SR. Signed ones are also stored in the PACS

Reports whose QA result is "Warning" have to be approved one by one in the workspace. Reports cannot be deleted here.

---

## Related

- [Fast Reporting Workflow](fast-report.md) — for individual cases
- [Complex Case Workflow](complex-case.md) — when a case turns out to be complex
- [Keyboard Shortcuts](../doctors/tastenkuerzel.md) — full shortcut reference
