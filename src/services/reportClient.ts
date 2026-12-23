import { apiClient } from "./apiClient";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "";
const REPORTS_CREATE_ENDPOINT = import.meta.env.VITE_REPORTS_CREATE_URL ?? "/api/v1/reports/create";
const REPORTS_ENDPOINT = import.meta.env.VITE_REPORTS_URL ?? "/api/v1/reports";
const SR_EXPORT_ENDPOINT = import.meta.env.VITE_SR_EXPORT_URL ?? "/api/v1/reports";

const buildUrl = (path: string) => new URL(path, API_BASE_URL || window.location.origin).toString();

/** Have the backend refuse the write (409) if the saved text is not this version. */
const ifMatch = (version?: string) =>
  version ? { headers: { "If-Match": `"${version}"` } } : undefined;

const getFileNameFromDisposition = (value: string | null) => {
  if (!value) return null;
  const match = value.match(/filename="?([^";]+)"?/i);
  return match?.[1] ?? null;
};

export type SrExportFormat = "json" | "dicom";

export interface SrExportResult {
  blob: Blob;
  fileName: string;
  contentType: string;
  /** Whether the PACS has it, too. */
  isArchived: boolean;
}

export interface ReportAddendumResponsePayload {
  id: string;
  report_id: string;
  text: string;
  author_name: string;
  created_at: string;
}

/** A finding in the saved text that somebody has to know about at once. */
export interface CriticalAlert {
  id: string;
  report_id: string;
  finding_type: string;
  severity: string;
  matched_text?: string | null;
  notified_at: string;
  acknowledged_by?: string | null;
  acknowledged_at?: string | null;
}

export interface ReportResponsePayload {
  id: string;
  /** Hash of the report's text; send it back as `If-Match`. */
  version?: string;
  /** The version the logged-in user had open last; they can sign only that one. */
  viewed_version?: string | null;
  addenda?: ReportAddendumResponsePayload[];
  study_id: string;
  patient_id: string;
  status: string;
  findings_text: string;
  impression_text: string;
  created_at: string;
  updated_at: string;
  approved_at?: string | null;
  approved_by?: string | null;
  qa_status: string;
  qa_warnings: string[];
  inference_status?: string | null;
  inference_summary?: string | null;
  inference_confidence?: number | null;
  inference_model_version?: string | null;
  inference_job_id?: string | null;
  inference_completed_at?: string | null;
}

export interface ReportUpdatePayload {
  findingsText?: string;
  impressionText?: string;
  status?: string;
  actorId?: string;
}

export interface ReportCreatePayload {
  reportId?: string;
  studyId: string;
  patientId: string;
  status?: string;
  findingsText?: string;
  impressionText?: string;
}

interface ReportListParams {
  status?: string;
  limit?: number;
  offset?: number;
}

export interface ReportRevisionPayload {
  id: string;
  report_id: string;
  findings_text: string;
  impression_text: string;
  changed_by: string | null;
  changed_at: string;
  change_reason: string | null;
}

export interface PdfExportResult {
  blob: Blob;
  fileName: string;
}

export interface ReportComparisonPayload {
  priorStudyUid: string;
  priorSeriesUid?: string;
  timeDeltaDays?: number;
}

export interface ReportComparisonResponsePayload {
  id: string;
  current_report_id: string;
  prior_study_uid: string;
  prior_series_uid: string | null;
  time_delta_days: number | null;
  created_at: string;
}

export const reportClient = {
  async getReport(reportId: string): Promise<ReportResponsePayload> {
    return apiClient.get<ReportResponsePayload>(`${REPORTS_ENDPOINT}/${reportId}`);
  },
  async listReports(params: ReportListParams = {}): Promise<ReportResponsePayload[]> {
    return apiClient.get<ReportResponsePayload[]>(REPORTS_ENDPOINT, {
      query: {
        status: params.status,
        limit: params.limit,
        offset: params.offset,
      },
    });
  },
  async createReport(payload: ReportCreatePayload): Promise<ReportResponsePayload> {
    return apiClient.post<ReportResponsePayload>(REPORTS_CREATE_ENDPOINT, {
      report_id: payload.reportId,
      study_id: payload.studyId,
      patient_id: payload.patientId,
      status: payload.status,
      findings_text: payload.findingsText,
      impression_text: payload.impressionText,
    });
  },
  /** Tell the backend that this version of the text is on screen. */
  async recordView(reportId: string, version: string): Promise<void> {
    await apiClient.post(`${REPORTS_ENDPOINT}/${reportId}/views`, { version });
  },
  /** Have the saved text checked. Answers with all alerts of the report. */
  async checkCriticalFindings(reportId: string): Promise<CriticalAlert[]> {
    return apiClient.post<CriticalAlert[]>(`${REPORTS_ENDPOINT}/${reportId}/check-critical`);
  },
  /** The backend takes the name from the session; `name` only counts without one. */
  async acknowledgeCriticalAlert(
    reportId: string,
    alertId: string,
    name?: string,
  ): Promise<CriticalAlert> {
    return apiClient.patch<CriticalAlert>(
      `${REPORTS_ENDPOINT}/${reportId}/critical-alerts/${alertId}/acknowledge`,
      { acknowledgedBy: name },
    );
  },
  /**
   * Sign the saved report. The backend takes the signer from the session;
   * `signature` only counts where there is none.
   */
  async finalizeReport(
    reportId: string,
    signature?: string,
    version?: string,
  ): Promise<ReportResponsePayload> {
    return apiClient.post<ReportResponsePayload>(
      `${REPORTS_ENDPOINT}/${reportId}/finalize`,
      {
        approvedBy: signature,
        signature,
      },
      ifMatch(version),
    );
  },
  /** Supplement a finalized report. Answers with the report and all its addenda. */
  async addAddendum(
    reportId: string,
    text: string,
    author?: string,
  ): Promise<ReportResponsePayload> {
    return apiClient.post<ReportResponsePayload>(`${REPORTS_ENDPOINT}/${reportId}/addenda`, {
      text,
      author,
    });
  },
  async updateReport(
    reportId: string,
    payload: ReportUpdatePayload,
    version?: string,
  ): Promise<ReportResponsePayload> {
    return apiClient.patch<ReportResponsePayload>(
      `${REPORTS_ENDPOINT}/${reportId}`,
      {
        findings_text: payload.findingsText,
        impression_text: payload.impressionText,
        status: payload.status,
        actorId: payload.actorId,
      },
      ifMatch(version),
    );
  },
  async exportStructuredReport(
    reportId: string,
    format: SrExportFormat = "dicom",
  ): Promise<SrExportResult> {
    const response = await fetch(
      buildUrl(`${SR_EXPORT_ENDPOINT}/${reportId}/export-sr?format=${format}`),
      {
        method: "GET",
        credentials: "include",
      },
    );

    if (!response.ok) {
      const message = await response.text();
      throw new Error(message || "DICOM SR export failed");
    }

    const blob = await response.blob();
    const fallbackType = format === "dicom" ? "application/dicom" : "application/dicom+json";
    const contentType = response.headers.get("content-type") || fallbackType;
    const fileName =
      getFileNameFromDisposition(response.headers.get("content-disposition")) ??
      `report-${reportId}-sr.${format === "dicom" ? "dcm" : "json"}`;

    const isArchived = response.headers.get("x-archived") === "true";
    return { blob, fileName, contentType, isArchived };
  },
  async getRevisions(reportId: string): Promise<ReportRevisionPayload[]> {
    return apiClient.get<ReportRevisionPayload[]>(`${REPORTS_ENDPOINT}/${reportId}/revisions`);
  },
  async createComparison(
    reportId: string,
    payload: ReportComparisonPayload,
  ): Promise<ReportComparisonResponsePayload> {
    return apiClient.post<ReportComparisonResponsePayload>(
      `${REPORTS_ENDPOINT}/${reportId}/comparisons`,
      {
        priorStudyUid: payload.priorStudyUid,
        priorSeriesUid: payload.priorSeriesUid,
        timeDeltaDays: payload.timeDeltaDays,
      },
    );
  },
  async getComparisons(reportId: string): Promise<ReportComparisonResponsePayload[]> {
    return apiClient.get<ReportComparisonResponsePayload[]>(
      `${REPORTS_ENDPOINT}/${reportId}/comparisons`,
    );
  },
  async getReportsByPatient(patientId: string, limit = 20): Promise<ReportResponsePayload[]> {
    return apiClient.get<ReportResponsePayload[]>(`${REPORTS_ENDPOINT}/by-patient/${patientId}`, {
      query: { limit },
    });
  },
  async exportPdf(reportId: string): Promise<PdfExportResult> {
    const response = await fetch(buildUrl(`${REPORTS_ENDPOINT}/${reportId}/export-pdf`), {
      method: "GET",
      credentials: "include",
    });
    if (!response.ok) {
      const message = await response.text();
      throw new Error(message || "PDF export failed");
    }
    const blob = await response.blob();
    const fileName =
      getFileNameFromDisposition(response.headers.get("content-disposition")) ??
      `report-${reportId}.pdf`;
    return { blob, fileName };
  },

  /**
   * Stream impression tokens via SSE.
   *
   * Returns an async generator that yields text chunks as the model produces
   * them. Falls back to a single non-streaming response when streaming is not
   * supported.
   *
   * @example
   * let text = '';
   * for await (const chunk of reportClient.streamImpression({ findingsText })) {
   *   text += chunk;
   *   setImpression(text);
   * }
   */
  async *streamImpression(params: {
    findingsText?: string;
    imageUrls?: string[];
    reportId?: string;
  }): AsyncGenerator<string> {
    const body = JSON.stringify({
      findings_text: params.findingsText ?? "",
      image_urls: params.imageUrls ?? [],
      report_id: params.reportId,
    });

    const response = await fetch(buildUrl("/api/v1/reports/stream-impression"), {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body,
    });

    if (!response.ok || !response.body) {
      const msg = await response.text().catch(() => "Unknown error");
      throw new Error(`Stream impression failed (${response.status}): ${msg}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice("data:".length).trim();
        if (payload === "[DONE]") return;
        // Restore escaped newlines
        yield payload.replace(/\\n/g, "\n");
      }
    }
  },
};
