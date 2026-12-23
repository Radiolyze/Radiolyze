# AI in Radiolyze — What Every Radiologist Should Know

This page explains how the AI works, what it can and cannot do, and how to work with it safely.
No technical background is required.

---

## What the AI Does

Radiolyze uses an AI model called **MedGemma** — a language model by Google that was trained on medical images and texts, among other data. It runs only when you start it:

| Button | What the AI gets | What it returns |
|---|---|---|
| **Generate** (Impression panel) | Your findings text and a sample of images from the open series | One or two sentences for the impression |
| **AI Analysis** (Findings panel) | Only the images | The same text for findings and impression |
| **Analyze frame** (viewer toolbar) | The current image | Boxes around conspicuous regions. Chest X-rays (CR/DX) only |

By default the sample has up to 16 images. If the comparison with a prior study is open, up to 8 of its images are added. The switch **Use all frames** sends all of them.

The AI does **not** access the hospital information system, the patient's history, previous laboratory results, or clinical notes.

---

## What the AI Outputs

| Output | What it is | Where it appears |
|---|---|---|
| **Text** | One or two sentences | In the empty field as unsaved text, and in the **AI Analysis** section above the impression. Existing text is not replaced |
| **Evidence** | The images the AI refers to, or all images sent | AI Analysis; click an entry to go to the image |
| **Model and prompts** | The configured name of the model, name and version of the prompts | AI Analysis |
| **Confidence** | Not usable, see below | AI Analysis |

---

## Understanding Confidence Levels

The model does not return a percentage. The figure next to **Confidence** is a default set by the administrator, 0% if nothing was changed. The percentage shown with demo text is random.

!!! warning "Ignore the confidence"
    The figure says nothing about the result. Review every text with the same care.

---

## What the AI Can Do Well

Nobody has measured how good the suggestions in Radiolyze are. Google's own test results are in the [Model Card](../compliance/model-card-medgemma.md); according to them the model has mainly been evaluated with single images.

---

## What the AI Cannot Do

| Limitation | Why it matters |
|---|---|
| **No access to patient history** | AI does not know about prior diagnoses, allergies, or clinical question |
| **No correlation with lab values** | AI cannot interpret imaging in the context of elevated troponin, tumour markers, etc. |
| **Limited rare-finding performance** | Uncommon pathologies may be missed or misnamed |
| **No true 3D understanding** | AI receives a sample of single images, not the full volumetric dataset |
| **Mainly evaluated in English** | It is asked to answer in the language of your findings; this does not always work |
| **Population bias** | Model was trained on specific datasets; performance varies by patient demographics |

---

## How to Use AI Suggestions Safely

### Always read the full draft

Never approve an impression that you have not read word by word. AI text can sound authoritative while being incorrect.

### Compare findings to images

For every finding mentioned in the AI draft, locate it in the images. If you cannot see it, remove it from the impression.

### Pay attention to laterality

Left/right errors are a known AI failure mode. Verify that every side mentioned is correct.

### Correct, do not just append

If the AI draft contains an error, fix it — do not add a correction note at the end. The final signed report must read as your own professional statement.

### Use clinical context the AI lacks

Add information the AI cannot know: "In the context of new fever and raised CRP…", "Compared with the post-operative baseline…", "The referring clinician's question was…"

---

## Documenting Disagreements

When you correct or reject an AI suggestion:

- Click **Edit** and change or clear the text, then save.
- No additional action is required. The text the AI returned is kept with the job, earlier saved versions of the report are kept, and the audit trail records who saved and who signed.

The report itself does not show which parts came from the AI.

---

## Who Is Responsible for the Report?

**You are.** The radiologist who clicks "Approve & Finalize" is responsible for the entire content of the signed report. The AI is a tool that assists with drafting; it cannot carry clinical or legal responsibility.

This principle is reflected in Radiolyze's design:

- Approval is always manual and requires your explicit action.
- AI text is unsaved until you save it.
- You can only sign a report whose current version you have opened.
- The audit trail records your identity and the time of the signature, and for each AI job the name of the model.

---

## What to Do When AI Output Is Systematically Wrong

If you notice the AI consistently making the same type of error on your institution's studies:

1. Document the pattern (which type of error, on which modality/presentation).
2. Report it to your administrator and the Radiolyze project via a [GitHub issue](https://github.com/radiolyze/radiolyze/issues).
3. In the meantime, treat AI output for that pattern as unreliable and rely on manual reporting.

Systematic issues are addressed by prompt adjustments or model updates — not by ignoring individual errors.

---

## Quick Reference

| Situation | Do this |
|---|---|
| AI draft looks correct | Read every line, then approve |
| AI draft has one error | Correct the specific error, then approve |
| AI draft is completely wrong | Clear the field, write impression manually |
| AI gives no output | Check with administrator; report manually |
| "Demo text, not an AI result" | No AI is configured. Delete the text from the fields |
| Finding not visible in images | Remove from impression |
| Laterality seems wrong | Verify carefully in images before keeping |
