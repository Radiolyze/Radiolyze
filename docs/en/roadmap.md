# Roadmap

> **Last reconciled against the code:** 2026-09-02, `main` @ `0081341`;
> Phase 4 and the next steps again on 2026-12-23, `main` @ `bcf4bd2`.
> Tick the box in the same PR that implements the item. At the last audit this
> file had drifted by eight already-completed entries, and stale entries are
> not free: they cost two duplicate PRs (#233/#236, #266/#267), each started by
> a second pass that found finished work still listed as open. The full audit
> is in `docs-internal/status-and-next-themes.md`.

## Phase 1: UI MVP (0-4 Weeks)

- [x] Finalize 3-column layout
- [x] Cornerstone Viewer integration (Stack, Tools, W/L Presets)
- [x] Stabilize Findings/Impression panels
- [x] ASR pipeline connection (audio upload + API fallback)
- [x] Basic QA checks and status overlay
- [x] Annotation export (JSON)
- [x] Stack prefetch/lazy load

## Phase 2: Backend Orchestrator (4-8 Weeks)

- [x] FastAPI endpoints (create/get/update/list/finalize + QA/ASR/Impression/Audit)
- [x] Orthanc DICOMweb integration (QIDO-RS studies/series + WADO-RS frames, Basic Auth)
- [x] Docker Compose stack (Frontend + Backend + Postgres + Orthanc)
- [x] WebSocket live updates (report status, QA events)
- [x] Inference queue (RQ + Redis, mock inference)
- [x] Audit logging (API + worker events, pagination + UI integration)
- [x] Notifications (audit log + WS refresh)

## Phase 3: Comparison Mode & Priors (6-10 Weeks)

- [x] ComparisonViewer with split view
- [x] Prior studies selection (study + series)
- [x] Frame synchronization (proportional)
- [x] Swap views (toggle layout)
- [x] Viewport synchronization (zoom, pan, window/level)
- [x] Prior studies timeline in sidebar
- [x] Automatic matching suggestions
- [x] Prior studies fetch via DICOMweb (PatientID filter)

## Phase 3.5: Maintenance & Refactoring

- [x] Viewer modularization (hooks, config separation)
- [x] DicomViewer split into subcomponents (Toolbar, Overlays, Empty-State)
- [x] ComparisonViewer split into subcomponents (Toolbar, Pane, Sync-Indicator)
- [x] Viewport sync/persistence hooks consolidated
- [x] Cornerstone debug logging via env flag
- [x] Backend router split (Reports, Inference, Prompts, Audit, Monitoring, WS)
- [x] Backend utils (Hashing/Inference/Metrics/Time) + get_db dependency
- [x] Frontend ReportWorkspace container + Inference/QA helpers

## Phase 4: Compliance Ready (10-14 Weeks)

- [x] Human Oversight dialog + audit trail (the logged-in user signs a version they have opened; signed reports are immutable, corrections are addenda; critical findings have to be acknowledged; report, AI and account events are recorded; not recorded: changes to templates and guidelines)
- [~] EU AI Act documentation (drafts; no conformity assessment, no clinical review of the FMEA)
- [x] Drift monitoring (API report + snapshot persistence, APScheduler job via `DRIFT_SCHEDULE_HOURS`, Monitoring UI)
- [~] Security hardening (AuthN, HTTPS with `prod.yml`, rate limits and RBAC for `radiologist`/`admin` done; no user interface for accounts, no penetration test)

## Phase 5: Production (14-22 Weeks)

- [x] DICOM SR export (JSON + binary export + UI; signed reports are archived via STOW-RS when exported)
- [~] Templates + Guidelines (search with embeddings or ILIKE done; the image `postgres:16` in the compose file has no pgvector; the templates panel shows built-in lists, not the stored templates; nothing is passed to the model)
- [x] vLLM GPU worker (Compose + API integration, multimodal)
- [x] DICOM -> image pipeline for multimodal inference (`retrieve_rendered_frame` + Redis-cached `retrieve_and_cache_frame`)
- [x] Batch Reporting Dashboard (multi-select, bulk approval and export, counters)
- [x] Report history / audit log UI
- [x] Observability (metrics endpoint + drift report + OpenTelemetry tracing, `backend/app/tracing.py`)

## Phase 5.5: MedGemma Capability Expansion (16-24 Weeks)

- [x] MedGemma bounding-box localization pipeline (backend: prompt, parser, DB persistence)
- [x] AI findings overlay (SVG overlay, color coding, Eye/EyeOff toggle, hover details)
- [x] Index.tsx wiring: pass report.inferenceFindings as findings prop to DicomViewer
- [x] On-demand frame localization: API endpoint POST /api/v1/inference/localize (single frame, fast response via job polling)
- [x] "Analyze frame" button in DicomViewer toolbar (send current frame to localization endpoint)
- [x] 3D readiness: slice order (IPP-z -> SliceLocation -> InstanceNumber), spacing, VOI/WL persistence
- [x] Longitudinal context: current/prior pairs + time delta (`ReportComparison` model + API)
- [x] Structured outputs (JSON Schema via `guided_json`, strict validation behind `VLLM_SCHEMA_STRICT`)
- [x] Evidence indices mandatory for image inputs (`model_validator` in `ai_schemas.py`)
- [ ] Optional: WSI/patch manifest + tile inputs
- [ ] Data capture mode (rendered PNG + manifest)

## Phase 6: Scale & Optimization (22+ Weeks)

- [ ] Performance optimization (web worker, streaming)
- [ ] Medusa/multi-token decoding for lower latency
- [ ] Multi-site deployment
- [x] Advanced viewer tools (MPR, VRT, annotation suite)
- [ ] Analytics dashboard

## Phase 7: 3D Tissue Models (parallel to Phase 5/6)

- [x] **M1**: Bone-HU end-to-end pipeline (segmenter microservice, backend orchestrator, vtk.js MeshViewer, GLB+VTP+NIfTI export, audit events) — see `components/segmenter.md`
- [x] **M2**: TotalSegmentator multi-organ (~104 classes, GPU build, per-label lazy mesh loading, label search/sort)
- [~] **M3**: Polish (color editor, loading skeletons, cross-section clip plane and ROCm variant done; mesh bundle budget open)
- [x] **M4**: DICOM SEG export via `highdicom` with STOW-RS push to Orthanc (push button in MeshViewer, `segmentation_pushed_to_pacs` audit)

## Next Steps (Next Sprint)

The current priorities are maintenance, not features. Reasoning from September:
`docs-internal/status-and-next-themes.md`.

1. Shorten the list of modules exempt from mypy (16 in `backend/pyproject.toml`). The check itself blocks the CI.
2. Finish i18n (#117): the lint rule still warns, and some texts in the viewer are German in both languages.
3. Raise the frontend coverage floor (34% of lines, `vitest.config.ts`).
4. Split `tasks.py` (1052 lines), the last of the backend monoliths (#293).
5. Phase 6, after an audit of its own — its items are listed, not analysed.

## Risks and Dependencies

- GPU availability for inference
- DICOM vendor-specific behavior
- EU AI Act interpretations and notified bodies
