import { useCallback, useRef, useState } from "react";
import type { Report } from "@/types/radiology";
import type { ReportStore, ReportTexts } from "@/hooks/reporting/useReportStore";
import { ApiError } from "@/services/apiClient";
import { reportClient } from "@/services/reportClient";
import { mapReportResponse } from "@/services/reportMapping";

interface UseReportMutationsParams {
  store: Pick<ReportStore, "acceptSaved" | "getDraft" | "getReport" | "report" | "syncReports">;
  /** Told about every copy the server returns, to update the worklist. */
  onServerReport?: (report: Report) => void;
}

export interface UseReportMutationsReturn {
  /** Whether a write to the report on screen is under way. */
  isSaving: boolean;
  /** Save what is unsaved in both texts. Resolves to what was sent, if anything. */
  saveReport: (reportId: string) => Promise<Partial<ReportTexts> | null>;
  /** Save, then sign exactly that text. */
  approveReport: (reportId: string, signature?: string) => Promise<void>;
  addAddendum: (reportId: string, text: string, author?: string) => Promise<void>;
  refreshReport: (reportId: string) => Promise<void>;
}

/**
 * The writes on a report: save, sign-off, addendum.
 *
 * They run one after the other. A sign-off that overtakes a save would sign the
 * text before the correction, and two saves at once would report a conflict the
 * user has with themselves.
 *
 * Every write names the version it is based on. When the backend refuses one as
 * outdated (409) or not fit to be signed (422), the current copy is fetched, so
 * that the user sees what is there now; their own text stays in the draft.
 */
export function useReportMutations({
  store,
  onServerReport,
}: UseReportMutationsParams): UseReportMutationsReturn {
  const { acceptSaved, getDraft, getReport, syncReports } = store;
  const [pending, setPending] = useState<Record<string, number>>({});
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const accept = useCallback(
    (response: Parameters<typeof mapReportResponse>[0], sent: Partial<ReportTexts> = {}) => {
      const report = mapReportResponse(response, getReport(response.id));
      acceptSaved(report, sent);
      onServerReport?.(report);
      return report;
    },
    [acceptSaved, getReport, onServerReport],
  );

  const refreshReport = useCallback(
    async (reportId: string) => {
      const report = mapReportResponse(await reportClient.getReport(reportId));
      syncReports([report]);
      onServerReport?.(report);
    },
    [onServerReport, syncReports],
  );

  const enqueue = useCallback(
    <T>(reportId: string, write: () => Promise<T>): Promise<T> => {
      const count = (change: number) =>
        setPending((prev) => ({ ...prev, [reportId]: (prev[reportId] ?? 0) + change }));

      const run = async () => {
        try {
          return await write();
        } catch (error) {
          if (error instanceof ApiError && [409, 422].includes(error.status)) {
            await refreshReport(reportId).catch(() => undefined);
          }
          throw error;
        } finally {
          count(-1);
        }
      };

      count(1);
      const result = queue.current.then(run, run);
      queue.current = result;
      return result;
    },
    [refreshReport],
  );

  /** Write the draft. Returns the version that is saved afterwards. */
  const writeDraft = useCallback(
    async (reportId: string) => {
      const draft = getDraft(reportId);
      if (!draft) return { sent: null, version: getReport(reportId)?.version };

      const sent = draft.text;
      const response = await reportClient.updateReport(
        reportId,
        { findingsText: sent.findings, impressionText: sent.impression },
        draft.baseVersion,
      );
      return { sent, version: accept(response, sent).version };
    },
    [accept, getDraft, getReport],
  );

  const saveReport = useCallback(
    (reportId: string) => enqueue(reportId, async () => (await writeDraft(reportId)).sent),
    [enqueue, writeDraft],
  );

  const approveReport = useCallback(
    (reportId: string, signature?: string) =>
      enqueue(reportId, async () => {
        const { version } = await writeDraft(reportId);
        // The approval dialog showed this text. Noting it on opening may have
        // failed, and the backend signs nothing the user did not have open.
        if (version) await reportClient.recordView(reportId, version);
        accept(await reportClient.finalizeReport(reportId, signature, version));
      }),
    [accept, enqueue, writeDraft],
  );

  const addAddendum = useCallback(
    (reportId: string, text: string, author?: string) =>
      enqueue(reportId, async () => {
        accept(await reportClient.addAddendum(reportId, text, author));
      }),
    [accept, enqueue],
  );

  const reportId = store.report?.id;
  return {
    isSaving: Boolean(reportId && pending[reportId]),
    saveReport,
    approveReport,
    addAddendum,
    refreshReport,
  };
}
