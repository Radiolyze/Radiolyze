# Troubleshooting — Common Problems for Radiologists

This page covers problems you might encounter during your reporting session and what to do about them.
For infrastructure problems, contact your IT administrator.

---

## Study Not Found / Not Loading

**Problem:** A study is missing from the worklist, or clicking it does nothing.

**Steps:**
1. The worklist shows the newest 25 studies. Click **Load older** below it, or refresh the page (`F5`) if the study has just been sent. Unsaved text is lost when you refresh.
2. Check with the technician whether the study was sent to the correct PACS (Orthanc) — modalities are sometimes configured to send to a different destination.
3. Ask your administrator to check in the Orthanc UI whether the study arrived.

**If images load but appear blank or corrupted:**
- Try a different browser (Chrome or Firefox work best).
- Ask your administrator to check the DICOMweb connection.

---

## Voice Dictation (ASR) Not Working

**Problem:** Clicking the microphone does nothing, or no text appears after you stop the recording. The app shows no error message in these cases.

The text never appears while you speak. The recording is transcribed after you stop it.

**Check in order:**
1. **Browser microphone permission** — look for a microphone icon in the browser address bar; click it and allow access.
2. **Correct microphone selected** — in your OS sound settings, ensure the dictation microphone is set as default input.
3. **ASR service running** — ask your administrator whether the ASR service (MedASR or Whisper) is active. Without it, no text appears.
4. **Size** — recordings over 25 MB are refused. Dictate in sections.
5. **Language** — set the language you speak under Settings → **Audio & Dictation**.

**Poor transcription quality:**
- Speak at a normal pace — too fast or too slow reduces accuracy.
- Use a headset or close-talking microphone instead of a built-in laptop microphone.
- Reduce background noise.
- Medical ASR is tuned for standard terminology — avoid heavy abbreviations or local slang.

---

## AI Does Not Generate an Impression

**Problem:** Clicking "Generate" produces no output, or an error message appears.

| Message | Likely cause |
|---|---|
| None, the button is greyed out | The findings are empty, an AI job is running, or the report is approved |
| "AI generation failed" | The AI service is not reachable, took too long, or could not load the images |
| "Frame analysis failed" | The image is not a chest X-ray (CR/DX), or the AI service is not reachable |
| "Too many requests. Please wait a moment." | More than 10 AI jobs in a minute |
| "Your text was not replaced. …" | The field already had text. The suggestion is in the **AI Analysis** section |
| "Demo text, not an AI result" | CPU-only mode — AI is disabled, the text is invented. It is also inserted into empty fields: delete it there |
| No message, spinner keeps spinning | The job is waiting or running. Save your text, then reload the page if it takes too long |

**What to do:**
- In CPU mode or without AI: write the impression manually.
- Inform your administrator if AI was previously working and stopped.
- Continue reporting — AI assistance is optional; manual reporting is always possible.

---

## Viewer Problems

**Problem:** Images appear black, distorted, or do not scroll.

1. **Click on the viewer panel first** — shortcuts do not work while the cursor is in a text field.
2. **Try resetting the view** — press `R` to reset windowing and zoom.
3. **Switch windowing preset** — select a preset in the toolbar if the image is too dark/bright. The presets are made for CT.
4. **Reload the study** — click on a different study, then click back to the original.
5. **Hard-refresh the browser** — `Ctrl + Shift + R` (Chrome/Firefox) to clear the cache.

**MPR or 3D view not available:**
- The buttons **MPR** and **3D** only appear for CT, MR and PET series with at least 10 images.
- **3D Model** is only available for CT and needs at least 30 images.

---

## Report Not Saving

**Problem:** "Approve & Finalize" is greyed out, or an error is shown.

1. **Findings and impression** — both need text.
2. **QA Checks** — a failed check blocks approval, a warning does not.
3. **Critical findings** — the red banner lists them. Each one has to be acknowledged. This notifies nobody; inform the referring physician yourself.
4. **"The report was changed elsewhere in the meantime"** — somebody else saved the report. Compare the versions and choose **Keep my text** or **Use the saved text**.
5. **"The report is already approved"** — corrections are only possible as an addendum.
6. **Network** — press `Ctrl + S` to test whether saving works.

!!! warning "Unsaved text is only in this browser tab"
    It is lost when you reload or close the page, or when the session ends (after 8 hours by default). **Unsaved changes** above the findings tells you that there is some.

---

## Performance: Slow Loading / Long Wait Times

**Problem:** Studies take a long time to load, or the viewer scrolls slowly.

- **Large series:** images are loaded as you scroll, with a few on either side in advance. MPR and 3D need the whole series first.
- **Browser hardware acceleration:** ensure GPU acceleration is enabled in your browser settings (Chrome: Settings → System → Use hardware acceleration).
- **Multiple tabs:** close unused browser tabs to free memory.
- **Large 3D reconstructions:** VRT volumes are GPU-intensive. If the 3D viewer is slow, switch to the MPR view.

---

## Prior Studies Not Appearing

**Problem:** The Prior Studies panel is empty, but you know previous studies exist.

- Prior studies are matched by patient ID from the PACS. Only the newest 12 studies of a patient are considered. If the patient ID differs across studies (e.g., due to a name change or ID correction), automatic matching may fail.
- Ask your administrator to verify that prior studies are stored in the same Orthanc instance.
- You can open Radiolyze in a second browser tab and select the other study there.

---

## When to Contact Your Administrator

Contact IT/administration for:

- ASR service is consistently down
- AI model is not available
- Studies are not arriving in the worklist from the modality
- Authentication or login problems
- Any patient data concern (PHI visible in logs, unexpected data)

When reporting a problem, provide:
- Time the problem occurred
- Study UID or patient ID (without full patient name in email)
- Browser name and version
- Screenshot of any error message
