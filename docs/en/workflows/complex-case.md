# Complex Case Workflow

**Best for:** CT and MR studies with multiple series, lesion measurement, and prior study comparison

---

## When to Use This Workflow

Use the Complex Case Workflow when:

- The study has multiple series (axial, coronal, sagittal reconstructions)
- Comparison with prior examinations is needed (oncology follow-up, post-treatment assessment)
- Lesion measurement or change documentation is required
- Clinical guidelines need to be referenced (RECIST, RADS criteria)

---

## Step-by-Step

### 1. Select the Study

Click the study in the worklist sidebar.

**Before starting, confirm:**

- Correct patient and study date
- Expected modality and body region loaded
- All requested series are available (if a series is missing, contact the technologist)

---

### 2. Navigate the Series

The series list in the left sidebar shows all series of the study, for example:

| Typical CT series | Purpose |
|---|---|
| Axial | Primary diagnostic view |
| Coronal | Organ relationships, diaphragm, vasculature |
| Sagittal | Spine, retroperitoneum |
| Axial + contrast | Phase-specific enhancement |

Click any series to load it. Switch between series with the series list — images load progressively.

**Use windowing presets** appropriate to the region:

| Region | Preset (the names are German in both languages) |
|---|---|
| Chest CT — lung parenchyma | CT Lunge |
| Chest CT — mediastinum | CT Weichteil |
| Abdomen | CT Abdomen |
| Bone | CT Knochen |
| Brain | CT Gehirn |

The presets are for CT only.

---

### 3. Activate MPR View (if available)

For CT, MR and PET series with at least 10 images, activate the MPR (Multi-Planar Reconstruction) viewer:

- Click the **MPR** button above the image
- Three panels appear: Axial · Sagittal · Coronal
- Moving the crosshair in any panel updates the others
- Press `1`, `2`, or `3` to maximise a single plane; `Esc` to return to the three-panel view
- Adjust the window with `Shift` + left-click + drag
- Toggle MIP (Maximum Intensity Projection) with `M` for vascular studies

---

### 4. Measure Lesions

Press `M` to activate the measurement tool.

Draw a measurement line across the lesion in the axial plane. For RECIST measurements:
- Measure the **longest diameter** of the lesion
- Measure the **perpendicular diameter** in the same plane
- Record measurements in the Findings text

The tool shows the distance in millimetres (in px if the image has no spacing). It does not save the measurement: write it into the findings, or download it with **Export** in the toolbar.

---

### 5. Load Prior Studies for Comparison

**Prior Studies** in the left sidebar lists other studies with the same patient ID in the PACS, newest first, with a suggestion for the best match. Only the newest 12 studies of a patient are considered.

Click **Enable comparison** above the image:

- Current study on the left, prior study on the right; **Swap** exchanges them
- Select prior study and series in the bar above
- Both sides scroll together; the **Sync** menu also links zoom, position and window

**Compare prior report** at the bottom of the right column shows the differences to the text of an earlier report.

**Comparing measurements:**
1. Activate the measurement tool (`M`) in the current study
2. Measure the current lesion size
3. In the prior study, measure the same lesion
4. Note the change in the Findings dictation

**If prior studies are not appearing:**
- The patient ID must match exactly between studies in Orthanc
- Ask your administrator to verify that prior studies were sent to the same PACS instance

---

### 6. Dictate Findings by System / Region

Dictate systematically into the Findings panel. For a chest CT:

> *"Lungs: 1.2 cm nodule in the right lower lobe (series 3, image 45), previously 0.9 cm on 2025-03-15, representing an increase of 3 mm (33%). No new nodules. No consolidation. Bilateral pleural effusion, right greater than left, small in volume. Heart and pericardium: normal cardiac size. Mediastinum: no lymphadenopathy. Bones: no lytic or sclerotic lesions."*

Structure findings to:
- Describe each finding with location, size, and density/signal characteristics
- State comparison values when priors are available ("previously X, now Y")
- Note absence of expected findings ("no lymphadenopathy")

---

### 7. Request AI Impression

Click **"Generate"** in the Impression panel. This step is optional.

The AI gets your findings text and up to 16 images of the open series, plus up to 8 images of the prior study if the comparison is open. It returns one or two sentences. It does not know the clinical question or treatment context.

**Always edit the AI draft to:**

- Confirm or correct the primary diagnosis
- Add clinical context not present in imaging alone
- Use your institution's preferred vocabulary for follow-up recommendations

---

### 8. Reference Guidelines (if configured)

**Guidelines** (right column) is a search in the texts your administrator has entered. Radiolyze comes without any. Type a term such as "Fleischner"; the panel does not select guidelines by study or findings, and it does not change the report.

---

### 9. QA Check

The checks are the same as for simple reports: missing or very short text, a reminder of the Fleischner criteria if the findings contain "Rundherd", and the rules of your institution. They do not check measurements, comparisons, or whether impression and findings match.

A failed check blocks approval. Critical findings have to be acknowledged; nobody is notified by that.

---

### 10. Approve

Click **"Approve & Finalize"** or press `Ctrl + Enter`. Review the full report in the approval dialog before confirming. Afterwards only addenda are possible.

---

## Tips for Complex Cases

- **Navigate systematically** — use a mental checklist appropriate to the modality before dictating
- **Measure first, dictate second** — complete all measurements before dictating to have numbers ready
- **Load the prior before dictating** — then you have the comparison values ready
- **Zoom in on lesions** — use `Z` mode for detailed assessment; `R` resets the view and goes to the first image
- **Use MPR for lesion characterisation** — a lesion measured only on axial may have a different true longest diameter on coronal or sagittal

---

## Modality-Specific Notes

### CT Chest
- Use both lung and mediastinal windowing; document findings in both windows
- Vessels: the 3D view has an angiography preset (`4`)

### CT Abdomen/Pelvis
- Systematic approach: liver → biliary → pancreas → spleen → kidneys → adrenals → vessels → retroperitoneum → bowel → pelvis → bones
- Note contrast phase for each series (unenhanced, arterial, portal venous, delayed)

### MR Brain
- Review DWI (acute stroke), FLAIR (white matter, cortex), T1 (anatomy, enhancement), T2 (oedema, mass effect)
- Note laterality and hemisphere for every finding
