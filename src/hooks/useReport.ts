import { useState } from "react";
import type { QACheck, Report } from "@/types/radiology";
import {
  useInference,
  type AnalyzeImagesResult,
  type InferenceRequestOptions,
} from "@/hooks/reporting/useInference";
import {
  useReportMutations,
  type UseReportMutationsReturn,
} from "@/hooks/reporting/useReportMutations";
import { useReportStore, type ReportStore } from "@/hooks/reporting/useReportStore";
import { useQaChecks, type QaCheckInput, type QaCheckOutcome } from "@/hooks/reporting/useQaChecks";

export type GenerateImpressionOptions = InferenceRequestOptions;
export type AnalyzeImagesOptions = InferenceRequestOptions;
export type { AnalyzeImagesResult };

interface UseReportReturn extends ReportStore, UseReportMutationsReturn {
  isLoading: boolean;
  qaChecks: QACheck[];
  generateImpression: (findings: string, options?: GenerateImpressionOptions) => Promise<string>;
  analyzeImages: (options?: AnalyzeImagesOptions) => Promise<AnalyzeImagesResult>;
  runQAChecks: (input?: QaCheckInput) => Promise<QaCheckOutcome>;
}

/**
 * The report editing surface: the reports themselves plus everything a
 * workspace does to them.
 *
 * This is a composition of four focused hooks, each usable on its own:
 *
 * - `useReportStore` — the saved reports and the unsaved text, by report id
 * - `useReportMutations` — save, sign-off and addendum round trips
 * - `useInference` — queue an AI job and record its result
 * - `useQaChecks` — run the QA checks and mirror the outcome
 *
 * @param onServerReport told about every report copy a write returns
 */
export function useReport(onServerReport?: (report: Report) => void): UseReportReturn {
  const store = useReportStore();
  const { report, updateReport } = store;
  const [isLoading, setIsLoading] = useState(false);

  const mutations = useReportMutations({ store, onServerReport });
  const inference = useInference({ report, updateReport, setIsLoading });
  const qa = useQaChecks({ report, updateReport });

  return { ...store, ...mutations, ...inference, ...qa, isLoading };
}
