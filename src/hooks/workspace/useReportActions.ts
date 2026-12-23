import i18n from "@/i18n";
import { useCallback, useEffect } from "react";
import { toast } from "sonner";
import type { Report } from "@/types/radiology";
import type { QaCheckInput, QaCheckOutcome } from "@/hooks/reporting/useQaChecks";
import type { UseCriticalFindingsResult } from "@/hooks/reporting/useCriticalFindings";
import type { UseReportMutationsReturn } from "@/hooks/reporting/useReportMutations";
import type { ReportStore } from "@/hooks/reporting/useReportStore";
import { ApiError } from "@/services/apiClient";
import { auditLogger } from "@/services/auditLogger";
import { reportClient } from "@/services/reportClient";
import { logger } from "@/lib/logger";
import { isFinalStatus } from "@/lib/reportStatus";

interface UseReportActionsOptions {
  report: Report | null;
  /** The screen shows the user's own text while the saved one differs. */
  hasConflict: boolean;
  getReport: ReportStore["getReport"];
  saveReport: UseReportMutationsReturn["saveReport"];
  approveReport: UseReportMutationsReturn["approveReport"];
  addAddendum: UseReportMutationsReturn["addAddendum"];
  runQAChecks: (input?: QaCheckInput) => Promise<QaCheckOutcome>;
  /** The report's critical findings; signing needs them acknowledged. */
  critical: Pick<UseCriticalFindingsResult, "recheck" | "acknowledge">;
}

export interface UseReportActionsResult {
  /** `signature` only counts without a login; otherwise the session signs. */
  approve: (signature?: string) => Promise<void>;
  acknowledgeCritical: (alertId: string, name?: string) => Promise<void>;
  /** Save findings and impression. Resolves to whether the text is saved now. */
  save: () => Promise<boolean>;
  /** Resolves to whether the addendum was added. */
  addAddendum: (text: string, author?: string) => Promise<boolean>;
  exportStructuredReport: (format: "json" | "dicom") => Promise<void>;
}

/**
 * What a radiologist does to the open report: save it, sign it off, supplement
 * it afterwards, export it.
 *
 * Opening one is audited from here too, because the audit trail treats a read
 * as an event in its own right — a report that was looked at and left alone
 * still has to be accounted for.
 */
export function useReportActions({
  report,
  hasConflict,
  getReport,
  saveReport,
  approveReport,
  addAddendum,
  runQAChecks,
  critical: { recheck, acknowledge },
}: UseReportActionsOptions): UseReportActionsResult {
  const reportId = report?.id;
  const isFinal = isFinalStatus(report?.status);

  useEffect(() => {
    if (!reportId) return;
    void auditLogger.logEvent({ eventType: "report_opened", reportId });
  }, [reportId]);

  const version = report?.version;
  useEffect(() => {
    if (!reportId || !version || hasConflict || isFinal) return;
    reportClient
      .recordView(reportId, version)
      .catch((error) => logger.warn("Failed to record that the report was opened", error));
  }, [hasConflict, isFinal, reportId, version]);

  /** A refused write is not a fault: say what happened to the report instead. */
  const describeFailure = useCallback(
    (id: string, error: unknown, fallback: string) => {
      if (!(error instanceof ApiError && error.status === 409)) return i18n.t(fallback);
      return isFinalStatus(getReport(id)?.status)
        ? i18n.t("errors:report.alreadyFinalized")
        : i18n.t("errors:report.changedElsewhere");
    },
    [getReport],
  );

  const approve = useCallback(
    async (signature?: string) => {
      if (!reportId) return;
      try {
        await approveReport(reportId, signature?.trim() || undefined);
        toast.success(
          i18n.t("report:approval.finalizedBy", {
            approver: getReport(reportId)?.approvedBy ?? signature,
          }),
        );
      } catch (error) {
        logger.warn("Report finalize failed", error);
        // Signing saves the text first, so it may be the first check of it.
        const isRefused = error instanceof ApiError && error.status === 422;
        if (isRefused && (await recheck()).length > 0) {
          toast.error(i18n.t("report:criticalFinding.acknowledgeFirst"));
          return;
        }
        toast.error(describeFailure(reportId, error, "errors:report.approveFailed"));
      }
    },
    [approveReport, describeFailure, getReport, recheck, reportId],
  );

  const acknowledgeCritical = useCallback(
    async (alertId: string, name?: string) => {
      try {
        await acknowledge(alertId, name);
      } catch (error) {
        // Refused because somebody else already did: the list shows who.
        if (error instanceof ApiError && error.status === 409) return;
        logger.warn("Acknowledging the critical finding failed", error);
        toast.error(i18n.t("report:criticalFinding.acknowledgeFailed"));
      }
    },
    [acknowledge],
  );

  const save = useCallback(async () => {
    if (!reportId || isFinal) return false;
    try {
      const saved = await saveReport(reportId);
      toast.success(i18n.t("report:toast.saved"));
      if (saved) {
        const stored = getReport(reportId);
        void runQAChecks({
          reportId,
          findingsText: stored?.findingsText,
          impressionText: stored?.impressionText,
        });
      }
      return true;
    } catch (error) {
      logger.warn("Report update failed", error);
      toast.error(describeFailure(reportId, error, "errors:report.saveFailed"));
      return false;
    }
  }, [describeFailure, getReport, isFinal, reportId, runQAChecks, saveReport]);

  const supplement = useCallback(
    async (text: string, author?: string) => {
      if (!reportId) return false;
      try {
        await addAddendum(reportId, text, author);
        toast.success(i18n.t("report:addendum.added"));
        return true;
      } catch (error) {
        logger.warn("Adding the addendum failed", error);
        toast.error(i18n.t("errors:report.addendumFailed"));
        return false;
      }
    },
    [addAddendum, reportId],
  );

  const exportStructuredReport = useCallback(
    async (format: "json" | "dicom") => {
      if (!reportId) {
        return;
      }

      let blobUrl: string | null = null;
      try {
        const result = await reportClient.exportStructuredReport(reportId, format);
        blobUrl = URL.createObjectURL(result.blob);
        const link = document.createElement("a");
        link.href = blobUrl;
        link.download = result.fileName;
        link.click();
        if (format === "json") toast.success(i18n.t("report:export.success"));
        else if (result.isArchived) toast.success(i18n.t("report:export.archived"));
        else if (isFinal) toast.warning(i18n.t("report:export.notArchived"));
        else toast.success(i18n.t("report:export.draft"));
      } catch (error) {
        logger.warn("DICOM SR export failed", error);
        toast.error(i18n.t("errors:report.exportFailed"));
      } finally {
        if (blobUrl) URL.revokeObjectURL(blobUrl);
      }
    },
    [isFinal, reportId],
  );

  return {
    approve,
    acknowledgeCritical,
    save,
    addAddendum: supplement,
    exportStructuredReport,
  };
}
