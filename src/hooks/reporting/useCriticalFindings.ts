import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { reportClient, type CriticalAlert } from "@/services/reportClient";

export interface UseCriticalFindingsResult {
  alerts: CriticalAlert[];
  /** The check did not get through, so an empty list says nothing. */
  isUnchecked: boolean;
  /** Check the saved text again. Resolves to the alerts nobody has acknowledged. */
  recheck: () => Promise<CriticalAlert[]>;
  acknowledge: (alertId: string, name?: string) => Promise<void>;
}

const NO_ALERTS: CriticalAlert[] = [];

export const isOpenAlert = (alert: CriticalAlert) => !alert.acknowledged_at;

/**
 * The critical findings in a report, checked by the backend on opening and
 * after every saved change. Unsaved text is not checked, but signing saves
 * first, and the backend signs nothing with an open alert.
 */
export function useCriticalFindings(
  reportId: string | undefined,
  version: string | undefined,
): UseCriticalFindingsResult {
  const queryClient = useQueryClient();
  const { data, isError, refetch } = useQuery({
    queryKey: ["criticalFindings", reportId, version],
    queryFn: () => reportClient.checkCriticalFindings(reportId!),
    enabled: Boolean(reportId),
    // Keep the warning up while a new version is checked, but never show it
    // with another patient.
    placeholderData: (previous, query) => (query?.queryKey[1] === reportId ? previous : undefined),
  });

  const recheck = useCallback(
    async () => ((await refetch()).data ?? NO_ALERTS).filter(isOpenAlert),
    [refetch],
  );

  const acknowledge = useCallback(
    async (alertId: string, name?: string) => {
      if (!reportId) return;
      try {
        await reportClient.acknowledgeCriticalAlert(reportId, alertId, name);
      } finally {
        // Also after a failure: somebody else may have been faster.
        await queryClient.invalidateQueries({ queryKey: ["criticalFindings", reportId] });
      }
    },
    [queryClient, reportId],
  );

  return { alerts: data ?? NO_ALERTS, isUnchecked: isError, recheck, acknowledge };
}
