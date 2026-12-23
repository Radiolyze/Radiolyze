import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ApiError } from "@/services/apiClient";
import { reportClient, type ReportResponsePayload } from "@/services/reportClient";
import { logger } from "@/lib/logger";
import type { BatchReport } from "@/hooks/useBatchReports";

interface UseBatchBulkActionsArgs {
  /** The selected reports that may be signed, as the dialog lists them. */
  approvable: BatchReport[];
  selectedIds: Set<string>;
  updateReport: (id: string, change: Partial<ReportResponsePayload>) => void;
  setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
}

export function useBatchBulkActions({
  approvable,
  selectedIds,
  updateReport,
  setSelectedIds,
}: UseBatchBulkActionsArgs) {
  const { t } = useTranslation("batch");

  const [isProcessing, setIsProcessing] = useState(false);
  const [processProgress, setProcessProgress] = useState(0);

  const handleBulkApprove = useCallback(
    async (signature: string) => {
      if (approvable.length === 0) return;

      setIsProcessing(true);
      setProcessProgress(0);

      let processed = 0;
      let failed = 0;
      let refused = 0;

      for (const { id, version } of approvable) {
        try {
          // Signs exactly the text this list was loaded with. The backend also
          // refuses it if the signer never had that text open.
          updateReport(id, await reportClient.finalizeReport(id, signature, version));
        } catch (error) {
          logger.warn("Failed to finalize report", error);
          if (error instanceof ApiError && error.status === 422) refused++;
          else failed++;
        } finally {
          processed++;
          setProcessProgress((processed / approvable.length) * 100);
        }
      }

      setIsProcessing(false);
      setProcessProgress(0);
      setSelectedIds(new Set());

      const signed = processed - failed - refused;
      if (signed > 0) {
        toast.success(t("bulk.completed", { count: signed }));
      }
      if (refused > 0) {
        toast.error(t("bulk.refused", { count: refused }));
      }
      if (failed > 0) {
        toast.error(t("bulk.failed", { count: failed }));
      }
    },
    [approvable, setSelectedIds, t, updateReport],
  );

  const handleBulkExport = useCallback(async () => {
    if (selectedIds.size === 0) return;
    setIsProcessing(true);
    setProcessProgress(0);

    const ids = Array.from(selectedIds);
    const total = ids.length;
    let processed = 0;
    let failed = 0;
    let archived = 0;

    for (const id of ids) {
      try {
        const result = await reportClient.exportStructuredReport(id, "dicom");
        if (result.isArchived) archived++;
        const url = URL.createObjectURL(result.blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = result.fileName;
        link.click();
        URL.revokeObjectURL(url);
      } catch (error) {
        logger.warn("Bulk export failed", error);
        failed++;
      } finally {
        processed++;
        setProcessProgress((processed / total) * 100);
      }
    }

    setIsProcessing(false);
    setProcessProgress(0);
    setSelectedIds(new Set());

    if (failed === 0) {
      toast.success(t("bulk.exported", { count: total, archived }));
    } else {
      toast.error(t("bulk.failed", { count: failed }));
    }
  }, [selectedIds, setSelectedIds, t]);

  return {
    isProcessing,
    processProgress,
    handleBulkApprove,
    handleBulkExport,
  };
}
