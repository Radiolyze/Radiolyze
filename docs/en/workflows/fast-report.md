# Fast Reporting Workflow

**Best for:** Routine single-series studies (chest X-ray, plain films, simple ultrasound)

---

## When to Use This Workflow

Use Fast Reporting when:

- The study has one or two image series (e.g., PA + lateral CXR)
- No systematic prior comparison is needed
- The clinical question is straightforward
- You are working through a worklist of similar cases

For CT/MR studies with multiple series or required prior comparison, use the [Complex Case Workflow](complex-case.md).

---

## Step-by-Step

### 1. Select from the Worklist

Click a study in the left sidebar worklist. The newest studies come first.

The viewer loads the study automatically.

**Check:**

- Correct patient name and study date at the top of the left sidebar
- Image quality acceptable (not blurry, correct body part)

---

### 2. Review the Image

Take a systematic look before dictating:

1. **Orientation** — confirm PA vs. AP, lateral projection labelled correctly
2. **Technical quality** — rotation, inspiration, exposure
3. **Lung fields** — both lung fields visible, check for consolidation, effusion, pneumothorax
4. **Heart** — cardiac silhouette size, mediastinum width
5. **Bones** — ribs, clavicles, visible spine
6. **Soft tissues and tubes** — any visible lines or tubes

Adjust brightness and contrast with the Window/Level tool if needed. The presets in the toolbar are made for CT.

---

### 3. Dictate Findings

Click the **microphone button** in the Findings panel or press `Ctrl + M`.

Speak your findings by anatomical region:

> *"Lungs: No consolidation. No pleural effusion. No pneumothorax. Heart: Normal in size. Mediastinum: No widening. Bones: No acute fracture visible. Soft tissues: Unremarkable."*

Stop dictation with `Ctrl + M`. The text appears after that. Click **Edit** to correct it.

!!! tip "Tips for better ASR accuracy"
    - Speak at a normal pace — not too fast
    - Use full words instead of abbreviations ("bilateral" not "bil.")
    - Dictate section by section with a brief pause between regions
    - Stop after each section and correct errors before continuing

**Alternative:** Click **Edit** and type the findings.

---

### 4. Generate AI Impression

Click **"Generate"** in the Impression panel, or click **Edit** and write the impression yourself.

The draft appears as unsaved text if the field is empty. Without a configured AI it is invented demo text: delete it.

**What a draft may look like (invented example):**
> *"No active cardiopulmonary process. No pleural effusion or pneumothorax is identified."*

---

### 5. Review the AI Draft

Read the impression carefully:

- Does it match what you dictated and what you see?
- Are findings correctly sided (left/right)?
- Are any findings added that you did not see?
- Is the severity accurately characterised?

Edit as needed. Common corrections:

| Issue | Action |
|---|---|
| Wrong laterality | Correct directly in the text |
| AI added a finding you didn't see | Delete it |
| Severity overstated | Downgrade the wording |
| Missing clinical context | Add manually (e.g., "in the context of post-operative day 1…") |
| Non-standard terminology | Rewrite in your preferred style |

---

### 6. Save and Check QA

Press `Ctrl + S`. **QA Checks** below the impression shows the result for the saved text. The checks look for missing or very short text, not for a wrong side.

A red result blocks approval. If a red banner names a critical finding, acknowledge it; nobody is notified by that.

---

### 7. Approve the Report

Click **"Approve & Finalize"** — or press `Ctrl + Enter`.

The approval dialog shows the patient, the final report text and who is signing. Confirm. The text can then no longer be changed, only supplemented by an addendum.

---

## Tips for Speed

- **Use tool shortcuts** — press `P`, `M`, `Z` instead of toolbar clicks
- **Approve with keyboard** — `Ctrl + Enter` opens the approval dialog
- **Don't over-dictate** — normal findings need minimal description; focus your dictation on the abnormal

---

## If Something Goes Wrong

| Problem | Solution |
|---|---|
| ASR not starting | Check microphone permission; see [Troubleshooting](../doctors/troubleshooting.md) |
| AI gives no output | Write impression manually; report to administrator |
| Report not saving | See [Troubleshooting](../doctors/troubleshooting.md#report-not-saving) |
| Image not loading | Save your text, then reload the page; contact administrator if persists |
