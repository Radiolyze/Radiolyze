# Clinical Reporting Workflow

This page walks through the complete reporting workflow step by step — from selecting a study in the worklist to signing off the final report.

---

## Overview

A standard reporting session follows this sequence:

```
Worklist → Images → Findings → Impression (AI optional) → QA → Approval
```

---

## Step 1: Select a Study from the Worklist

The worklist (**Queue**) is at the bottom of the left sidebar. Each entry displays the patient name, the study description and the status of the report.

**Click any study** to load it. The DICOM viewer in the centre panel opens automatically. Patient, patient ID, date of birth, modality and study date are at the top of the sidebar. Check them before you start.

!!! tip "Order"
    The newest studies come first, 25 at a time. **Load older** gets more. The list cannot be sorted or filtered; to search for a report use the page **Batch Reporting**.

---

## Step 2: Review the Images

Once the study loads:

1. **Navigate series** — use the series list in the sidebar to switch between sequences (e.g., axial / coronal / sagittal for CT, or PA / lateral for CXR).
2. **Scroll through slices** — mouse scroll or `↑`/`↓` arrow keys move through the image stack.
3. **Adjust windowing** — select a CT preset in the toolbar (the names are German in both languages), or activate the Window/Level tool and drag.
4. **Use measurement tools** — press `M` to activate the ruler tool for lesion sizing. Lengths are in mm, or in px if the image has no spacing. Measurements are not saved; **Export** in the toolbar downloads them as JSON.
5. **Compare with prior studies** — if the sidebar lists **Prior Studies**, click **Enable comparison** above the image and select the study there.

!!! info "Image quality"
    If images appear distorted or do not load, check the DICOMweb connection with your administrator. Poor image quality reduces AI accuracy.

---

## Step 3: Dictate or Type Findings

Open the **Findings panel** in the right column.

### Option A: Voice Dictation (ASR)

1. Click the **microphone button** or press `Ctrl + M`.
2. Speak your findings clearly and at a normal pace.
3. Click the microphone again or press `Ctrl + M` to stop. The transcription appears after that, with the time in front, at the end of the findings.
4. Click **Edit**, then review and correct the text.

### Option B: Typed Entry

Click **Edit** and type your findings. **Save** stores findings and impression.

### Findings Structure

Structure findings by organ system or anatomical region, for example:

```
Lungs: No consolidation, no pleural effusion.
Heart: Normal cardiac silhouette.
Mediastinum: No widening.
Bones: No acute fracture.
```

---

## Step 4: Request AI Impression

Click **"Generate"** in the Impression panel.

This step is optional. The system sends your findings text and a sample of images from the open series to the AI model. A progress indicator appears while the AI processes. Without a configured AI, invented demo text appears, marked as such; delete it.

The AI draft appears in the Impression text field and is marked as unsaved. It becomes part of the report when you save or approve.

The AI only runs when you ask it to. If the field already contains text, it stays. The suggestion is then in the **AI Analysis** section, where you can insert it or replace your text with it.

**AI Analysis** in the Findings panel works without your text: the AI only reads the images and suggests text for both fields.

!!! warning "Always review the AI output"
    Read every line of the AI impression before accepting it. The AI can generate plausible but incorrect text. You are responsible for the final report.

---

## Step 5: Review and Edit the AI Draft

After the draft appears:

1. **Read the entire impression** — compare with your own findings and the images.
2. **Edit where needed** — click **Edit** and modify any part of the draft.
3. **Delete if necessary** — if the draft is unsuitable, clear the field and write the impression manually.
4. **Check for hallucinations** — AI can describe findings not visible in the images. Compare every stated finding against what you see.

Common AI errors to watch for:

| AI behaviour | What to check |
|---|---|
| Describes a finding you did not see | Re-examine the relevant image region |
| Misses an obvious finding | Manually add it to the impression |
| Uses incorrect laterality (left/right) | Verify against images carefully |
| Overstates severity | Downgrade to match actual imaging |
| Uses non-standard terminology | Rewrite in your institution's preferred style |

---

## Step 6: Check the QA Panel

**QA Checks** (right column, below the Impression) shows the result of the automated checks. They run after saving, after an AI draft, and when you approve:

| Check | What it tests | Result |
|---|---|---|
| Findings present | Findings text not empty | Blocks approval |
| Impression present | Impression text not empty | Blocks approval |
| Level of detail | Findings at least 50 characters | Warning |
| Fleischner criteria | Reminder if the findings contain "Rundherd" | Warning |

The names of the built-in checks appear in German in both languages. Your institution can add rules of its own. The checks do not understand the text: they find neither a wrong side nor a contradiction between findings and impression.

### Critical findings

If the saved text names a critical finding such as a pneumothorax or a pulmonary embolism, a red banner appears at the top of the right column. The report can only be approved once you have clicked **Acknowledge** and confirmed.

!!! warning "Nobody is notified"
    Inform the referring physician yourself.

---

## Step 7: Approve the Report

When you are satisfied with the report:

1. Click **"Approve & Finalize"** in the Impression panel — or press `Ctrl + Enter`.
2. An approval dialog shows the patient, the final report text and who is signing: the logged-in user.
3. Click **"Approve & Finalize"** in the dialog.

Unsaved changes are saved first. If someone else changed the report in the meantime, nothing is signed and you see both versions.

The approval is logged in the audit trail with your identity and the time. AI jobs are separate entries there, with the name of the model.

!!! note "Approving several reports at once"
    The page **Batch Reporting** only signs reports that you have opened in their current version. **Open** in each row takes you there. If someone changes a report after that, open it again.

!!! warning "An approved report cannot be changed"
    Correct it with an **addendum** below the impression. It is attached with your name and the time, appears in the exports, and cannot be deleted either.

!!! info "What happens after approval"
    The report is not sent anywhere by itself. **DICOM SR** → **DICOM SR (Binary)** downloads it and stores it in the PACS; the app says whether that worked. Exporting the same text again does not add a second copy. Drafts can be downloaded but are not stored in the PACS.

---

## Workflow Differences by Modality

| Modality | Specific steps |
|---|---|
| **Chest X-ray (CXR)** | PA and lateral are separate series or images; switch in the series list or scroll. **Analyze frame** is available |
| **CT (Abdomen, Thorax)** | MPR and 3D views from 10 images; use windowing presets; compare with priors for size |
| **MR** | Navigate multiple sequences; check FLAIR, DWI, T1, T2 as relevant |
| **Batch mode** | See [Batch Reporting Workflow](../workflows/batch-reporting.md) |

---

## Keyboard Shortcuts for This Workflow

| Action | Shortcut |
|---|---|
| Toggle microphone | `Ctrl + M` |
| Save draft | `Ctrl + S` |
| Approve report | `Ctrl + Enter` |
| Reset viewer | `R` |
| Measure tool | `M` |

Full shortcut reference: [Keyboard Shortcuts](tastenkuerzel.md)
