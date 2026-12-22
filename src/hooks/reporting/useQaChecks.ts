import i18n from "@/i18n";
import { useCallback, useRef, useState } from "react";
import type { QACheck, QAStatus, Report } from "@/types/radiology";
import { mockQAChecks } from "@/data/mockData";
import { qaClient } from "@/services/qaClient";
import {
  buildChecksFromService,
  getQaStatus,
  getWarningsFromChecks,
} from "@/hooks/reporting/qaHelpers";
import { logger } from "@/lib/logger";

const allowMockFallback = import.meta.env.VITE_ALLOW_MOCK_FALLBACK === "true";

export interface QaCheckInput {
  reportId?: string;
  findingsText?: string;
  impressionText?: string;
}

export interface QaCheckOutcome {
  status: QAStatus;
  checks: QACheck[];
  warnings: string[];
}

interface UseQaChecksParams {
  report: Report | null;
  updateReport: (id: string, update: (report: Report) => Report) => void;
}

export interface UseQaChecksReturn {
  qaChecks: QACheck[];
  runQAChecks: (input?: QaCheckInput) => Promise<QaCheckOutcome>;
}

const NO_CHECKS: QACheck[] = allowMockFallback ? mockQAChecks : [];

/**
 * The QA half of `useReport`: run the checks and mirror the outcome onto the
 * report they were run for, which need not be the one on screen any more.
 *
 * `runQAChecks` never rejects. QA is advisory — a failed check run should show
 * the radiologist a warning, not break the editor — so a request failure
 * resolves to a `warn` outcome (or, when `VITE_ALLOW_MOCK_FALLBACK` is set,
 * to the canned checks).
 */
export function useQaChecks({ report, updateReport }: UseQaChecksParams): UseQaChecksReturn {
  const [checksByReport, setChecksByReport] = useState<Record<string, QACheck[]>>({});
  const latestRun = useRef<Record<string, number>>({});

  const reportId = report?.id;
  const findingsText = report?.findingsText;
  const impressionText = report?.impressionText;

  const runQAChecks = useCallback(
    async (input?: QaCheckInput): Promise<QaCheckOutcome> => {
      const targetId = input?.reportId ?? reportId;
      const run = targetId ? (latestRun.current[targetId] ?? 0) + 1 : 0;
      if (targetId) {
        latestRun.current[targetId] = run;
        updateReport(targetId, (prev) => ({ ...prev, qaStatus: "checking" }));
      }

      const publish = (outcome: QaCheckOutcome): QaCheckOutcome => {
        // A slow run must not replace the verdict on a newer text.
        if (targetId && latestRun.current[targetId] === run) {
          setChecksByReport((prev) => ({ ...prev, [targetId]: outcome.checks }));
          updateReport(targetId, (prev) => ({
            ...prev,
            qaStatus: outcome.status,
            qaWarnings: outcome.warnings,
          }));
        }
        return outcome;
      };

      try {
        const response = await qaClient.runChecks({
          reportId: targetId,
          findingsText: input?.findingsText ?? findingsText ?? "",
          impressionText: input?.impressionText ?? impressionText ?? "",
        });

        const checks = buildChecksFromService(response);
        return publish({
          checks,
          warnings: getWarningsFromChecks(checks, response),
          status: getQaStatus(checks, response),
        });
      } catch (error) {
        if (!allowMockFallback) {
          logger.warn("QA check failed.", error);
          return publish({
            checks: [],
            warnings: [i18n.t("errors:qa.checkFailed")],
            status: "warn",
          });
        }

        logger.warn("QA check failed, using mock checks.", error);
        return publish({
          checks: mockQAChecks,
          warnings: getWarningsFromChecks(mockQAChecks),
          status: getQaStatus(mockQAChecks),
        });
      }
    },
    [findingsText, impressionText, reportId, updateReport],
  );

  return {
    qaChecks: (reportId ? checksByReport[reportId] : undefined) ?? NO_CHECKS,
    runQAChecks,
  };
}
