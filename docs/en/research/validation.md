# Validation & Benchmarking Guide

How to measure, document, and report the performance of the AI system in your Radiolyze deployment. Required for EU AI Act Art. 9 and Art. 11 compliance.

---

## Why Validate Locally

Upstream benchmark results are measured on standardised, mostly English-language datasets. Your deployment may differ in:

- Scanner manufacturer and model (different image quality characteristics)
- Patient population demographics
- Reporting language (German, French, etc.)
- Institution-specific reporting conventions
- DICOM frame selection and windowing settings

**Local validation is not optional for clinical deployment.** It provides the evidence required under EU AI Act Art. 9 (risk management) and Art. 11 (technical documentation). Radiolyze itself has not been validated, and there is no built-in validation run; the steps below use the API.

---

## Validation Data Requirements

| Requirement | Guidance |
|---|---|
| Sample size | ≥ 100 cases per modality (≥ 200 for primary modality) |
| Gold standard | Radiologist-authored reports (not AI-assisted); ideally double-read |
| Case selection | Random sample from routine queue; include edge cases |
| Time period | Prospective preferred; retrospective acceptable if no selection bias |
| Data split | Validation set must be separate from any training/fine-tuning data |
| Anonymisation | Apply DICOM de-identification before any external processing |

---

## Step-by-Step Validation Process

### 1. Prepare the Dataset

Choose signed reports that were written without AI, and one series per study. The database does not know the modality; filter in Orthanc.

```bash
# 200 random signed reports of a quarter, StudyInstanceUIDs
docker compose exec -T db psql -U app app -t -A -c \
  "SELECT study_id FROM reports r WHERE status = 'finalized'
     AND approved_at >= '2026-01-01' AND approved_at < '2026-04-01'
     AND NOT EXISTS (SELECT 1 FROM inference_jobs j WHERE j.report_id = r.id)
   ORDER BY random() LIMIT 200" > studies.txt
```

Add the SeriesInstanceUID to each line of `studies.txt`, separated by a space. If the data leave the clinical environment, anonymise studies and reports first. Orthanc can anonymise a study (`POST /studies/{id}/anonymize`); text burned into the images stays.

### 2. Run Batch Inference

```bash
API=http://localhost:8000/api/v1
curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"<password>"}' $API/auth/login

# CT/MR: the whole series
while read -r STUDY SERIES; do
  curl -s -b cookies.txt -H 'Content-Type: application/json' $API/inference/volume \
    -d "{\"study_id\":\"$STUDY\",\"study_uid\":\"$STUDY\",\"series_uid\":\"$SERIES\"}"
  sleep 1   # at most 100 requests per minute
done < studies.txt
```

- **Do not send a `report_id`.** With it, the findings of that report go into the prompt, and the model sees the solution.
- For single images such as chest X-rays use `POST /api/v1/inference/queue` with `image_refs` (`study_id`, `series_id`, `instance_id`, `frame_index` 1, `stack_index` 0, an empty `wado_url`). It allows 10 requests per minute.
- Run this at a quiet time: the jobs share the queue and the GPU with everyday work.

### 3. Export Results

```bash
docker compose exec -T db psql -U app app -c "\copy (SELECT j.study_id, j.model_version, j.status, j.summary_text AS ai_text, r.findings_text, r.impression_text FROM inference_jobs j JOIN reports r ON r.study_id = j.study_id WHERE j.report_id IS NULL AND j.queued_at >= now() - interval '1 day') TO STDOUT WITH CSV HEADER" > validation_results.csv
```

The file contains report texts, so treat it as patient data.

### 4. Compute NLP Metrics

Install the evaluation dependencies:

```bash
pip install evaluate rouge-score bert-score
```

Example evaluation script:

```python
import csv
import evaluate

with open("validation_results.csv", newline="") as f:
    cases = [row for row in csv.DictReader(f) if row["status"] == "finished"]

references = [case["impression_text"] for case in cases]
predictions = [case["ai_text"] for case in cases]

# ROUGE scores (lexical overlap)
rouge = evaluate.load("rouge")
rouge_results = rouge.compute(predictions=predictions, references=references)
print("ROUGE-1:", rouge_results["rouge1"])
print("ROUGE-2:", rouge_results["rouge2"])
print("ROUGE-L:", rouge_results["rougeL"])

# BERTScore (semantic similarity)
bertscore = evaluate.load("bertscore")
bert_results = bertscore.compute(
    predictions=predictions,
    references=references,
    lang="en"  # or "de" for German
)
print("BERTScore F1 (mean):", sum(bert_results["f1"]) / len(bert_results["f1"]))
```

### 5. Clinical Quality Assessment

NLP metrics alone are insufficient for clinical validation. Additionally collect:

| Metric | How to measure |
|---|---|
| **Clinical accuracy rate** | Radiologist review: was the impression clinically correct? (Yes/No/Partially) |
| **Critical finding detection rate** | Of studies with critical findings, what % did the AI identify? |
| **False positive rate** | How often did AI generate findings not present in the image? |
| **Laterality error rate** | Left/right errors per 100 reports |
| **QA pass rate** | % of AI-generated impressions that passed QA without modification |
| **Radiologist acceptance rate** | % of AI impressions approved without edit |
| **Average edit distance** | Character-level difference between AI impression and final signed report |

### 6. Subgroup Analysis

Analyse performance across subgroups to detect bias:

| Subgroup | Why it matters |
|---|---|
| Modality (CXR, CT, MR) | Model performance varies by modality |
| Age group (< 18, 18–65, > 65) | Paediatric and geriatric presentations differ |
| Finding category (normal vs. abnormal) | Check false positive and false negative rates separately |
| Scanner manufacturer | Image quality and DICOM formatting vary |
| Study urgency (urgent vs. routine) | AI must not under-perform on urgent cases |

---

## NLP Metrics Reference

| Metric | What it measures | Typical range | Good threshold |
|---|---|---|---|
| ROUGE-1 | Unigram recall/precision | 0–1 | > 0.40 |
| ROUGE-2 | Bigram recall/precision | 0–1 | > 0.20 |
| ROUGE-L | Longest common subsequence | 0–1 | > 0.35 |
| BERTScore F1 | Semantic similarity (contextual embeddings) | 0–1 | > 0.85 |
| RadGraph F1 | Entity-relation graph overlap (radiology-specific) | 0–1 | > 0.35 |

**RadGraph F1** (used in MIMIC-CXR benchmarks) is the most rigorous radiology-specific metric because it evaluates clinical entity extraction and relationships, not just surface text overlap. Requires the `radgraph` library (Jain et al., 2021).

---

## Compliance Connection

Validation results feed directly into compliance documentation:

| Compliance requirement | Validation evidence |
|---|---|
| EU AI Act Art. 9 (Risk Management) | Validation results quantify residual risk R-02 (AI misses critical finding) |
| EU AI Act Art. 11 (Technical Docs) | Validation report = Annex IV § 7 (Performance Metrics & Validation) |
| EU AI Act Art. 72 (Post-Market Monitoring) | Baseline metrics for drift detection — compare ongoing QA rates to validation baseline |
| ISO 14971 Risk Management | Clinical accuracy rate informs probability estimates in FMEA |

Store validation results in the evidence package:

```bash
# Add to evidence package
cp validation_results.csv compliance-evidence-$(date +%Y%m%d)/
cp validation_report.pdf compliance-evidence-$(date +%Y%m%d)/
```

---

## Ongoing Monitoring

The page `/monitoring` and `GET /api/v1/monitoring/drift` compare the last days with the ones before:

- `inference.failure_rate`: share of AI jobs that failed
- `qa.pass_rate`, `qa.quality_score_avg`: result of the QA checks. They look at the form of a report, not at whether it is right
- `inference.confidence_avg`: says nothing, because vLLM returns no confidence

Thresholds are described under [Observability](../operations/observability.md#drift-monitoring). How often radiologists keep an AI text unchanged is not measured. It can be derived from `inference_jobs.summary_text` and the signed text.

Repeat the validation at fixed intervals and after every change of model or prompt.

---

## Reporting Validation Results

Minimum content of a validation report for regulatory purposes:

1. **System under test**: model version, inference config, vLLM version, date
2. **Dataset**: study count, modality breakdown, date range, anonymisation method
3. **Methodology**: gold standard creation, reviewer credentials, blinding approach
4. **Results**: NLP metrics table + clinical quality table + subgroup breakdown
5. **Comparison to upstream benchmarks**: how local results compare to published MedGemma benchmarks
6. **Limitations**: known gaps, excluded cases, population differences
7. **Conclusion**: acceptable for clinical deployment? Conditions / monitoring requirements?
8. **Sign-off**: clinical lead + compliance officer + date

---

## Related

- [MedGemma Deep Dive](medgemma.md) — upstream benchmark details
- [Model Switching](model-switching.md) — how to benchmark a new model after switching
- [Risk Management](../compliance/risk-management.md) — how validation feeds into FMEA
- [Evidence Overview](../compliance/evidence-overview.md) — where to store validation results
- [Observability](../operations/observability.md) — ongoing monitoring setup
