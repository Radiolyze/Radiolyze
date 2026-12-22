/**
 * Network stubs for the core-workflow E2E specs.
 *
 * Like `auth.spec.ts`, the backend is stubbed at the network layer rather than
 * run as a docker-compose stack, so the suite stays fast and deterministic in
 * CI without Postgres/Redis/Orthanc/vLLM. The stubs speak the same wire format
 * as the real services, so the app's own mapping and polling code runs
 * unmodified. Point `E2E_BASE_URL` at a running stack to exercise the real
 * thing instead.
 */

import type { Page, Route } from "@playwright/test";
import {
  STUDIES,
  buildReport,
  qidoInstanceRecord,
  qidoSeriesRecord,
  qidoStudyRecord,
  reportIdForStudy,
  type ReportPayload,
  type StudyFixture,
} from "./fixtures";

/** Orthanc is a different origin than the app; fulfilled responses need CORS. */
const DICOM_WEB_HEADERS = {
  "access-control-allow-origin": "*",
  "cross-origin-resource-policy": "cross-origin",
};

export interface InferenceOptions {
  /** Text the job returns as its summary — becomes findings and impression. */
  summary: string;
  confidence?: number;
  modelVersion?: string;
  /**
   * Job states served by `/inference/status/{id}`, one per poll. The last entry
   * repeats. `finished` yields the result, `failed` yields `error`.
   */
  statuses?: string[];
  error?: string;
}

export interface QaOptions {
  passes?: boolean;
  warnings?: string[];
  failures?: string[];
}

export interface AsrOptions {
  /** Transcript the service returns for a dictation. */
  text?: string;
  confidence?: number;
  /** HTTP status of the response; anything but 2xx exercises the failure path. */
  status?: number;
}

export interface MockBackendOptions {
  studies?: StudyFixture[];
  /** Per-report-id overrides applied to the default payload. */
  reportOverrides?: Record<string, Partial<ReportPayload>>;
  inference?: InferenceOptions;
  qa?: QaOptions;
  asr?: AsrOptions;
  /** A word that makes a report critical; signing then needs an acknowledgement. */
  criticalWord?: string;
  /** Who is logged in; signs whatever name a request carries. */
  sessionUser?: string;
}

export interface RecordedCall {
  url: string;
  ifMatch: string | null;
  method: string;
  body: Record<string, unknown> | null;
}

export interface MockBackend {
  /** Live report state — mutated by PATCH and finalize, readable from tests. */
  reports: Map<string, ReportPayload>;
  calls: {
    inferenceQueue: RecordedCall[];
    qaCheck: RecordedCall[];
    finalize: RecordedCall[];
    reportPatch: RecordedCall[];
    addenda: RecordedCall[];
    views: RecordedCall[];
    asrTranscript: RecordedCall[];
  };
}

const readBody = (route: Route): Record<string, unknown> | null => {
  const raw = route.request().postData();
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
};

/**
 * The dictation upload is `multipart/form-data`, not JSON, so `readBody` cannot
 * see it. The audio itself is binary and of no interest to a spec; what matters
 * is the metadata the UI attached to it and that a non-empty recording was sent
 * at all, so the file part is recorded by name and the request by byte count.
 */
const readAsrForm = (route: Route): Record<string, unknown> => {
  const request = route.request();
  const boundary = /boundary=(.+)$/.exec(request.headers()["content-type"] ?? "")?.[1];
  const raw = request.postData() ?? "";
  const fields: Record<string, unknown> = {
    filename: null,
    audioBytes: request.postDataBuffer()?.length ?? 0,
  };

  if (!boundary) return fields;

  for (const part of raw.split(`--${boundary}`)) {
    const name = /name="([^"]+)"/.exec(part)?.[1];
    if (!name) continue;
    const filename = /filename="([^"]*)"/.exec(part)?.[1];
    if (filename !== undefined) {
      fields.filename = filename;
      continue;
    }
    fields[name] = part.split("\r\n\r\n").slice(1).join("\r\n\r\n").trimEnd();
  }

  return fields;
};

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });

const dicomJson = (route: Route, body: unknown) =>
  route.fulfill({
    status: 200,
    contentType: "application/dicom+json",
    headers: DICOM_WEB_HEADERS,
    body: JSON.stringify(body),
  });

/**
 * Seed `useUserPreferences` before any page script runs. Only the keys given
 * here are pinned; the hook merges them over its own defaults, so a spec that
 * cares about one preference does not silently fix the others.
 */
export const pinUserPreferences = (page: Page, preferences: Record<string, unknown>) =>
  page.addInitScript((seed) => {
    window.localStorage.setItem("radiolyze-user-preferences", JSON.stringify(seed));
  }, preferences);

/**
 * Pin the UI language before any page script runs. `useUserPreferences`
 * defaults `uiLanguage` to 'de' and applies it on mount, which would otherwise
 * override i18n's own 'en' default depending on navigation order.
 */
export const pinEnglishLocale = (page: Page) => pinUserPreferences(page, { uiLanguage: "en" });

export async function mockWorkflowBackend(
  page: Page,
  options: MockBackendOptions = {},
): Promise<MockBackend> {
  const studies = options.studies ?? STUDIES;
  const inference: Required<Pick<InferenceOptions, "summary">> & InferenceOptions = {
    summary: "No acute cardiopulmonary abnormality.",
    confidence: 0.91,
    modelVersion: "e2e-mock-1",
    statuses: ["started", "finished"],
    ...options.inference,
  };
  const qa: QaOptions = options.qa ?? { passes: true };
  const asr: Required<AsrOptions> = {
    text: "No focal consolidation.",
    confidence: 0.94,
    status: 200,
    ...options.asr,
  };

  const reports = new Map<string, ReportPayload>(
    studies.map((study) => {
      const id = reportIdForStudy(study);
      return [id, buildReport(study, options.reportOverrides?.[id])];
    }),
  );

  const calls: MockBackend["calls"] = {
    inferenceQueue: [],
    qaCheck: [],
    finalize: [],
    reportPatch: [],
    addenda: [],
    views: [],
    asrTranscript: [],
  };

  const studyByUid = new Map(studies.map((study) => [study.uid, study]));
  const seriesByUid = new Map(
    studies.flatMap((study) => study.series.map((series) => [series.uid, series] as const)),
  );

  // Like the backend: the version identifies the text, and a write based on
  // another one, or on a signed report, is refused.
  const version = (report: ReportPayload) =>
    encodeURIComponent(`${report.findings_text}|${report.impression_text}`);
  /** What the session user had open last, which is all they may sign. */
  const viewed = new Map<string, string>();
  const withVersion = (report: ReportPayload) => ({
    ...report,
    version: version(report),
    viewed_version: options.sessionUser ? (viewed.get(report.id) ?? null) : null,
  });
  const refusal = (route: Route, report: ReportPayload) => {
    if (report.status === "finalized") return "Report is finalized; add an addendum instead";
    const ifMatch = route.request().headers()["if-match"];
    return ifMatch && ifMatch !== `"${version(report)}"`
      ? "Conflict: Report was modified by another user"
      : null;
  };
  const alerts = new Map<string, Record<string, unknown>>();
  const checkCritical = (report: ReportPayload) => {
    const word = options.criticalWord;
    const text = `${report.findings_text} ${report.impression_text}`;
    if (word && text.includes(word) && !alerts.has(report.id)) {
      alerts.set(report.id, {
        id: "alert-1",
        report_id: report.id,
        finding_type: word,
        severity: "critical",
        notified_at: "2026-07-21T10:50:00+00:00",
        acknowledged_at: null,
      });
    }
    return [alerts.get(report.id)].filter((alert) => alert !== undefined);
  };
  let writes = 0;
  const nextTimestamp = () => new Date(Date.UTC(2026, 6, 21, 11, 0, ++writes)).toISOString();

  /** Poll counter per job id, so a job can report `started` before `finished`. */
  const pollCounts = new Map<string, number>();

  const record = (list: RecordedCall[], route: Route, body?: Record<string, unknown>) =>
    list.push({
      url: route.request().url(),
      method: route.request().method(),
      ifMatch: route.request().headers()["if-match"] ?? null,
      body: body ?? readBody(route),
    });

  // --- Fallbacks (registered first: later routes take precedence) -----------

  // Unmocked API calls the workspace pings on mount (templates, prompts,
  // notifications, ...). Lists get `[]` rather than `{}` so components that map
  // over the response don't blow up on an unrelated endpoint.
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    (route) => json(route, route.request().method() === "GET" ? [] : {}),
  );

  // WADO-RS pixel data. Nothing decodes real pixels here, and Cornerstone
  // tolerates the failure — the workflow only needs the instance list to build
  // its image references.
  await page.route(
    (url) => url.pathname.startsWith("/dicom-web/"),
    (route) =>
      route.fulfill({ status: 404, headers: DICOM_WEB_HEADERS, body: "not found in E2E mock" }),
  );

  // --- DICOMweb (Orthanc) ---------------------------------------------------

  // QIDO study list. With a `PatientID` filter this is the prior-studies query
  // from `usePriorStudies`; each fixture patient has exactly one study, so the
  // hook correctly ends up with an empty prior list.
  await page.route(
    (url) => url.pathname === "/dicom-web/studies",
    (route) => {
      const patientId = new URL(route.request().url()).searchParams.get("PatientID");
      const studyUid = new URL(route.request().url()).searchParams.get("StudyInstanceUID");
      const matching = studies.filter(
        (study) =>
          (!patientId || study.patientId === patientId) && (!studyUid || study.uid === studyUid),
      );
      return dicomJson(route, matching.map(qidoStudyRecord));
    },
  );

  await page.route(
    (url) => /^\/dicom-web\/studies\/[^/]+\/series$/.test(url.pathname),
    (route) => {
      const studyUid = new URL(route.request().url()).pathname.split("/")[3];
      const study = studyByUid.get(studyUid);
      return dicomJson(route, (study?.series ?? []).map(qidoSeriesRecord));
    },
  );

  await page.route(
    (url) => /^\/dicom-web\/studies\/[^/]+\/series\/[^/]+\/instances$/.test(url.pathname),
    (route) => {
      const seriesUid = new URL(route.request().url()).pathname.split("/")[5];
      const series = seriesByUid.get(seriesUid);
      return dicomJson(
        route,
        (series?.instanceUids ?? []).map((uid, index) => qidoInstanceRecord(uid, index + 1)),
      );
    },
  );

  await page.route(
    (url) => /^\/dicom-web\/studies\/.+\/instances\/[^/]+\/metadata$/.test(url.pathname),
    (route) => {
      const segments = new URL(route.request().url()).pathname.split("/");
      const instanceUid = segments[segments.length - 2];
      return dicomJson(route, [qidoInstanceRecord(instanceUid, 1)]);
    },
  );

  // --- Reports --------------------------------------------------------------

  await page.route(
    (url) => url.pathname.startsWith("/api/v1/reports"),
    (route) => {
      const request = route.request();
      const { pathname } = new URL(request.url());
      const method = request.method();
      const tail = pathname.replace(/^\/api\/v1\/reports\/?/, "");

      if (tail === "qa-check") {
        record(calls.qaCheck, route);
        const body = readBody(route) ?? {};
        const warnings = qa.warnings ?? [];
        const failures = qa.failures ?? [];
        // Persist the verdict the way the real service does, so a later
        // finalize response doesn't hand the UI a stale `qa_status`.
        const reportId = typeof body.report_id === "string" ? body.report_id : null;
        const stored = reportId ? reports.get(reportId) : undefined;
        if (stored) {
          reports.set(stored.id, {
            ...stored,
            qa_status: failures.length > 0 ? "fail" : warnings.length > 0 ? "warn" : "pass",
            qa_warnings: warnings,
          });
        }
        return json(route, { passes: qa.passes ?? true, warnings, failures });
      }

      // Dictation upload. Shares the `/api/v1/reports` prefix with the report
      // routes below, so it has to be handled here rather than in a route of
      // its own — otherwise it falls through to the report lookup and 404s.
      if (tail === "asr-transcript" && method === "POST") {
        record(calls.asrTranscript, route, readAsrForm(route));
        if (asr.status < 200 || asr.status >= 300) {
          return json(route, { detail: "ASR service unavailable" }, asr.status);
        }
        return json(route, {
          text: asr.text,
          confidence: asr.confidence,
          timestamp: "2026-07-21T10:20:00+00:00",
        });
      }

      if (tail === "create" && method === "POST") {
        const body = readBody(route) ?? {};
        const id = String(body.report_id ?? `report-${String(body.study_id)}`);
        const existing = reports.get(id);
        if (existing) return json(route, withVersion(existing));
        const created: ReportPayload = {
          id,
          study_id: String(body.study_id ?? ""),
          patient_id: String(body.patient_id ?? ""),
          status: "pending",
          findings_text: "",
          impression_text: "",
          created_at: "2026-07-21T10:15:00+00:00",
          updated_at: "2026-07-21T10:15:00+00:00",
          approved_at: null,
          approved_by: null,
          qa_status: "pending",
          qa_warnings: [],
        };
        reports.set(id, created);
        return json(route, withVersion(created));
      }

      if (tail.startsWith("by-patient/")) return json(route, []);

      const finalizeMatch = tail.match(/^(.+)\/finalize$/);
      if (finalizeMatch && method === "POST") {
        record(calls.finalize, route);
        const report = reports.get(finalizeMatch[1]);
        if (!report) return json(route, { detail: "Report not found" }, 404);
        const body = readBody(route) ?? {};
        const refused = refusal(route, report);
        if (refused) return json(route, { detail: refused }, 409);
        if (options.sessionUser && viewed.get(report.id) !== version(report)) {
          return json(route, { detail: "Open the report before signing it" }, 409);
        }
        if (checkCritical(report).some((alert) => !alert.acknowledged_at)) {
          return json(route, { detail: "Report cannot be finalized" }, 422);
        }
        const claimed = typeof body.signature === "string" ? body.signature : null;
        const signature = options.sessionUser ?? claimed;
        const updated: ReportPayload = {
          ...report,
          status: "finalized",
          approved_by: signature,
          approved_at: "2026-07-21T11:00:00+00:00",
          updated_at: nextTimestamp(),
        };
        reports.set(updated.id, updated);
        return json(route, withVersion(updated));
      }

      const criticalMatch = tail.match(/^([^/]+)\/(check-critical|critical-alerts\/.+)$/);
      if (criticalMatch) {
        const report = reports.get(criticalMatch[1]);
        if (!report) return json(route, { detail: "Report not found" }, 404);
        if (criticalMatch[2] === "check-critical") return json(route, checkCritical(report));
        const acknowledged = {
          ...alerts.get(report.id),
          acknowledged_by: options.sessionUser ?? readBody(route)?.acknowledgedBy,
          acknowledged_at: "2026-07-21T10:55:00+00:00",
        };
        alerts.set(report.id, acknowledged);
        return json(route, acknowledged);
      }

      const viewsMatch = tail.match(/^(.+)\/views$/);
      if (viewsMatch && method === "POST") {
        record(calls.views, route);
        const report = reports.get(viewsMatch[1]);
        if (!report) return json(route, { detail: "Report not found" }, 404);
        if (readBody(route)?.version === version(report)) viewed.set(report.id, version(report));
        return route.fulfill({ status: 204 });
      }

      const addendaMatch = tail.match(/^(.+)\/addenda$/);
      if (addendaMatch && method === "POST") {
        record(calls.addenda, route);
        const report = reports.get(addendaMatch[1]);
        if (!report) return json(route, { detail: "Report not found" }, 404);
        const body = readBody(route) ?? {};
        const addenda = report.addenda ?? [];
        const updated: ReportPayload = {
          ...report,
          updated_at: nextTimestamp(),
          addenda: [
            ...addenda,
            {
              id: `addendum-${addenda.length + 1}`,
              report_id: report.id,
              text: String(body.text),
              author_name: options.sessionUser ?? String(body.author),
              created_at: "2026-07-21T12:00:00+00:00",
            },
          ],
        };
        reports.set(updated.id, updated);
        return json(route, withVersion(updated));
      }

      const subResourceMatch = tail.match(/^(.+)\/(revisions|comparisons)$/);
      if (subResourceMatch) {
        return json(route, method === "POST" ? { id: "comparison-1" } : []);
      }

      if (!tail && method === "GET") return json(route, [...reports.values()].map(withVersion));

      const report = reports.get(tail);
      if (!report) return json(route, { detail: "Report not found" }, 404);

      if (method === "PATCH") {
        record(calls.reportPatch, route);
        const refused = refusal(route, report);
        if (refused) return json(route, { detail: refused }, 409);
        const body = readBody(route) ?? {};
        const updated: ReportPayload = {
          ...report,
          findings_text:
            typeof body.findings_text === "string" ? body.findings_text : report.findings_text,
          impression_text:
            typeof body.impression_text === "string"
              ? body.impression_text
              : report.impression_text,
          status: report.status === "pending" ? "draft" : report.status,
          updated_at: nextTimestamp(),
        };
        if (viewed.get(report.id) === version(report)) viewed.set(report.id, version(updated));
        reports.set(updated.id, updated);
        return json(route, withVersion(updated));
      }

      return json(route, withVersion(report));
    },
  );

  // --- Inference ------------------------------------------------------------

  await page.route(
    (url) => url.pathname === "/api/v1/inference/queue",
    (route) => {
      record(calls.inferenceQueue, route);
      const body = readBody(route) ?? {};
      return json(route, {
        job_id: "job-e2e-1",
        status: "queued",
        report_id: body.report_id ?? null,
        study_id: body.study_id ?? null,
        model_version: inference.modelVersion,
      });
    },
  );

  await page.route(
    (url) => url.pathname.startsWith("/api/v1/inference/status/"),
    (route) => {
      const jobId = new URL(route.request().url()).pathname.split("/").pop() ?? "";
      const attempt = pollCounts.get(jobId) ?? 0;
      pollCounts.set(jobId, attempt + 1);

      const sequence = inference.statuses ?? ["finished"];
      const status = sequence[Math.min(attempt, sequence.length - 1)];

      if (status === "failed") {
        return json(route, {
          job_id: jobId,
          status,
          error: inference.error ?? "Inference job failed",
          result: null,
        });
      }

      return json(route, {
        job_id: jobId,
        status,
        result:
          status === "finished"
            ? {
                summary: inference.summary,
                confidence: inference.confidence,
                model_version: inference.modelVersion,
                completed_at: "2026-07-21T10:45:00+00:00",
              }
            : null,
      });
    },
  );

  return { reports, calls };
}
