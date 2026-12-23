# Guide for Radiologists & Physicians

This section covers everything you need to use Radiolyze for daily radiological reporting.
No technical background is required.

![Radiolyze UI (screenshot)](../../assets/screenshot-radiolyze.png)

---

## What you can do with Radiolyze

- **Open and navigate** DICOM studies from the worklist
- **Dictate findings** using voice recognition (ASR)
- **Request an AI draft** for findings and impression, based on your text and the images
- **Compare with prior studies** side by side with synchronised scrolling
- **Apply report templates** for consistent, structured reporting
- **Approve and finalise** the report with a mandatory review step

---

## Your Role in the AI Workflow

!!! info "You are always in control"
    Radiolyze AI generates **draft text only**. The AI runs only when you start it, and its text becomes part of the report only when you save it. Review it before you do. The system is designed to assist, not to replace clinical judgment.

    If you disagree with the AI suggestion, simply edit or delete it.

---

## Learning Path

If you are new to Radiolyze, work through these topics in order:

1. **[Fast Reporting Workflow](../workflows/fast-report.md)** — the standard workflow for a chest X-ray from the worklist to approval.
2. **[Complex Case Workflow](../workflows/complex-case.md)** — CT/MR studies with prior comparisons and multiple series.
3. **[Batch Reporting](../workflows/batch-reporting.md)** — working through many reports, with bulk approval.

---

## Your First Report (step-by-step)

1. **Pick a study** from the worklist (left sidebar).
2. **Review the images** in the centre viewer (scroll frames/series, apply window presets).
3. **Enter findings** (type or dictate if ASR is enabled).
4. **(Optional) Generate an AI impression** and treat it as a draft you must edit/approve.
5. **Save.** The QA checks run on the saved text.
6. **Approve** to finalise the report. It can then only be supplemented by addenda.

If AI is not configured (no GPU overlay), you can still report normally and approve. The AI buttons then return invented demo text, marked as such; do not use it.

---

## The Reporting Screen at a Glance

<div class="grid cards" markdown>

-   :material-view-list: **Left Sidebar**

    Patient, prior studies, series, and the worklist (**Queue**), newest studies first.

-   :material-monitor: **DICOM Viewer**

    Image viewer with zoom, pan, windowing, and measurement tools, comparison with prior studies, and MPR/3D views for CT, MR and PET.

-   :material-text-box-edit: **Right Panel**

    The reporting workspace: dictate or type findings, write the impression, request AI drafts, check QA, apply templates, and approve the final report.

</div>

---

## Quick Reference: Viewer Tools

| Action | How |
|---|---|
| :material-magnify: Zoom | Zoom tool (`Z`), then click and drag |
| :material-cursor-move: Pan | Pan tool (`P`), then click and drag |
| :material-brightness-6: Window/Level | Window/Level tool in the toolbar, then click and drag |
| :material-tune: Window Presets | List in the toolbar (CT soft tissue, lung, bone, brain, abdomen) |
| :material-arrow-left-right: Change series | Series list in the left sidebar |
| :material-layers-triple: Scroll through images | Scroll wheel or `↑` / `↓` |

---

## Quick Reference: Reporting Steps

| Step | What to do |
|---|---|
| :material-numeric-1-circle: Select study | Click a study in the left worklist |
| :material-numeric-2-circle: Review images | Navigate series, apply windowing presets |
| :material-numeric-3-circle: Dictate or type findings | Click the microphone, or "Edit" in the Findings panel |
| :material-numeric-4-circle: Request AI impression (optional) | Click "Generate" |
| :material-numeric-5-circle: Review AI draft | Read, edit, or delete AI suggestion |
| :material-numeric-6-circle: Save and check | Click "Save"; look at "QA Checks" and acknowledge critical findings |
| :material-numeric-7-circle: Approve | Click "Approve & Finalize" — the text can no longer be changed |

---

## Common Questions

**The AI did not generate an impression. What happened?**  
"Generate" needs text in the findings. If the AI service is not configured (no GPU overlay), invented demo text appears, marked as such. If it is configured but not reachable, you see "AI generation failed". Contact your administrator. You can always write the impression manually.

**Voice dictation is not working.**  
Check that your browser has microphone permission. Dictation needs MedASR (GPU overlay) or Whisper; confirm with your administrator that one of them is running.

**I cannot find my study.**  
The worklist shows the newest 25 studies first. Click "Load older" below it for more. If the study is not there either, ask your administrator whether it has been sent to the Orthanc PACS.

---

!!! warning "Research & teaching only"
    Radiolyze is **not** a medical device and is **not intended for clinical use or diagnostic purposes**.
    Use it **exclusively for research and education** (anonymised or synthetic data only).

    See: [Disclaimer](../legal/disclaimer.md)

---

More: [Reporting Workflow](workflow-befundung.md) · [AI Guide](ki-grundlagen.md) · [Keyboard Shortcuts](tastenkuerzel.md) · [Troubleshooting](troubleshooting.md)
