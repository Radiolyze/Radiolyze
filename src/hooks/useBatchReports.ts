import { useCallback, useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { reportClient, type ReportResponsePayload } from "@/services/reportClient";
import { mapReportResponse } from "@/services/reportMapping";
import { authClient } from "@/services/authClient";
import { useStudyLookup } from "@/hooks/useStudyLookup";
import { useWebSocket, type ReportStatusEvent } from "@/hooks/useWebSocket";
import type { ReportStatus, QAStatus } from "@/types/radiology";

export interface BatchReport {
  id: string;
  /** The text as listed; approving signs this version or nothing. */
  version?: string;
  /**
   * Whether the logged-in user had this version open. Where nobody logs in, the
   * backend cannot tell and does not ask.
   */
  isOpened: boolean;
  patientName: string;
  mrn: string;
  accessionNumber: string;
  modality: string;
  studyDescription: string;
  studyDate: string;
  status: ReportStatus;
  qaStatus: QAStatus;
  assignedTo: string;
  priority: "normal" | "urgent" | "stat";
  createdAt: string;
  turnaroundMinutes?: number;
}

const resolveTurnaroundMinutes = (createdAt: string, updatedAt: string) => {
  const created = Date.parse(createdAt);
  const updated = Date.parse(updatedAt);
  if (Number.isNaN(created) || Number.isNaN(updated)) return undefined;
  const diffMinutes = Math.round((updated - created) / 60000);
  return diffMinutes > 0 ? diffMinutes : undefined;
};

const BATCH_REPORTS_QUERY_KEY = ["batchReports"];
const BATCH_REPORTS_LIMIT = 200;

export function useBatchReports() {
  const { t } = useTranslation("batch");
  const { t: tCommon } = useTranslation("common");
  const { t: tReport } = useTranslation("report");

  const queryClient = useQueryClient();

  const {
    data: reportPayloads = [],
    isLoading,
    isError: hasReportsError,
  } = useQuery<ReportResponsePayload[]>({
    queryKey: BATCH_REPORTS_QUERY_KEY,
    queryFn: () => reportClient.listReports({ limit: BATCH_REPORTS_LIMIT }),
    // Coming back from the workspace, the reports opened there have to show.
    refetchOnMount: "always",
  });
  const errorMessage = hasReportsError ? t("table.loading") : null;

  const studyIds = useMemo(
    () => Array.from(new Set(reportPayloads.map((report) => report.study_id).filter(Boolean))),
    [reportPayloads],
  );
  const { studyMap, error: studyLookupError } = useStudyLookup(studyIds);

  useEffect(() => {
    if (studyLookupError) {
      toast.error(studyLookupError);
    }
  }, [studyLookupError]);

  const reports = useMemo((): BatchReport[] => {
    const isLoggedIn = Boolean(authClient.getUser());
    const safePayloads = Array.isArray(reportPayloads) ? reportPayloads : [];
    return safePayloads.map((payload) => {
      const report = mapReportResponse(payload);
      const study = studyMap[report.studyId];
      const fallbackAccession = report.studyId ? report.studyId.slice(0, 8) : "—";

      return {
        id: report.id,
        version: report.version,
        isOpened: !isLoggedIn || payload.viewed_version === payload.version,
        patientName: study?.patientName ?? `Report ${report.id.slice(0, 8)}...`,
        mrn: study?.mrn ?? report.patientId,
        accessionNumber: study?.accessionNumber ?? fallbackAccession,
        modality: study?.modality ?? "—",
        studyDescription: study?.studyDescription ?? tCommon("study.study"),
        studyDate: study?.studyDate || "—",
        status: report.status,
        qaStatus: report.qaStatus,
        assignedTo: report.approvedBy ?? "-",
        priority: "normal" as const,
        createdAt: report.createdAt,
        turnaroundMinutes: resolveTurnaroundMinutes(report.createdAt, report.updatedAt),
      };
    });
  }, [reportPayloads, studyMap, tCommon]);

  const updateReport = useCallback(
    (id: string, change: Partial<ReportResponsePayload>) => {
      queryClient.setQueryData<ReportResponsePayload[]>(BATCH_REPORTS_QUERY_KEY, (payloads) =>
        payloads?.map((payload) => (payload.id === id ? { ...payload, ...change } : payload)),
      );
    },
    [queryClient],
  );

  const handleReportStatus = useCallback(
    (event: ReportStatusEvent) => {
      const { reportId, payload } = event;

      if (payload.qaStatus) updateReport(reportId, { qa_status: payload.qaStatus });

      if (payload.qaStatus === "fail") {
        toast.error(`Report ${reportId.slice(0, 8)}... ${tReport("qa.failed")}`);
      } else if (payload.qaStatus === "pass") {
        toast.success(`Report ${reportId.slice(0, 8)}... ${tReport("qa.passed")}`);
      }
    },
    [tReport, updateReport],
  );

  const { isConnected: wsConnected } = useWebSocket({
    onReportStatus: handleReportStatus,
  });

  return {
    reports,
    /** There may be older reports that are not listed. */
    isTruncated: reports.length >= BATCH_REPORTS_LIMIT,
    updateReport,
    isLoading,
    errorMessage,
    wsConnected,
  };
}
