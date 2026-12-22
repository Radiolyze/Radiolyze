import i18n from "@/i18n";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import type { AIStatus, ImageRef, Report } from "@/types/radiology";
import type { AnalyzeImagesResult, GenerateImpressionOptions } from "@/hooks/useReport";
import type { QaCheckInput, QaCheckOutcome } from "@/hooks/reporting/useQaChecks";
import type { ReportField, ReportStore, ReportTexts } from "@/hooks/reporting/useReportStore";
import { inferenceClient } from "@/services/inferenceClient";
import { extractInferenceFindings, pollInferenceResult } from "@/hooks/reporting/inferenceHelpers";
import { logger } from "@/lib/logger";
import { isSameImage } from "@/lib/imageRefs";
import { isFinalStatus } from "@/lib/reportStatus";

interface UseWorkspaceInferenceOptions {
  report: Report | null;
  store: Pick<ReportStore, "editText" | "getOpenId" | "getReport" | "getTexts" | "updateReport">;
  /** Study the loaded images belong to; frame analysis is refused without it. */
  studyId?: string;
  imageRefs: ImageRef[];
  priorImageRefs: ImageRef[];
  includeAllFrames: boolean;
  generateImpression: (findings: string, options?: GenerateImpressionOptions) => Promise<string>;
  analyzeImages: (options?: GenerateImpressionOptions) => Promise<AnalyzeImagesResult>;
  runQAChecks: (input?: QaCheckInput) => Promise<QaCheckOutcome>;
  /** AI status pushed over the WebSocket for this report, if any. */
  liveAiStatus?: AIStatus;
}

export type SuggestionMode = "append" | "replace";

export interface UseWorkspaceInferenceResult {
  /** Local status merged with the live one — what the viewer should display. */
  aiStatus: AIStatus;
  isGenerating: boolean;
  isAnalyzingImages: boolean;
  isAnalyzingFrame: boolean;
  generateImpression: () => Promise<void>;
  analyzeImages: () => Promise<void>;
  analyzeFrame: (imageRef: ImageRef) => Promise<void>;
  /** Put the last AI text into a field that already has text. */
  takeSuggestion: (field: ReportField, mode: SuggestionMode) => void;
}

/**
 * The three ways this workspace asks the model for something: an impression
 * from written findings, a full read of the loaded images, and localization of
 * a single frame.
 *
 * They share one status, and that status has two sources — the job this tab
 * started, and whatever the WebSocket reports for the same report, which is how
 * a job started elsewhere still shows up here. A local status wins once set,
 * except that a live `error` always wins: a failure the backend knows about is
 * not something a stale local `idle` should hide.
 *
 * A job runs for seconds to minutes, and the user keeps working meanwhile. Its
 * status and result therefore stay with the report it was started for. It only
 * ever fills an empty field; replacing text takes `takeSuggestion`.
 */
export function useWorkspaceInference({
  report,
  store,
  studyId,
  imageRefs,
  priorImageRefs,
  includeAllFrames,
  generateImpression,
  analyzeImages,
  runQAChecks,
  liveAiStatus,
}: UseWorkspaceInferenceOptions): UseWorkspaceInferenceResult {
  const { editText, getOpenId, getReport, getTexts, updateReport } = store;
  const [statusByReport, setStatusByReport] = useState<Record<string, AIStatus>>({});
  const [imageJobs, setImageJobs] = useState<Record<string, boolean>>({});
  const [frameJobs, setFrameJobs] = useState<Record<string, boolean>>({});

  const reportId = report?.id;
  const isFinal = isFinalStatus(report?.status);
  const localAiStatus = (reportId && statusByReport[reportId]) || "idle";
  const isAnalyzingImages = Boolean(reportId && imageJobs[reportId]);
  const isAnalyzingFrame = Boolean(reportId && frameJobs[reportId]);

  const aiStatus: AIStatus =
    liveAiStatus === "error"
      ? "error"
      : localAiStatus === "idle"
        ? (liveAiStatus ?? "idle")
        : localAiStatus;

  const isGenerating = aiStatus === "queued" || aiStatus === "processing";

  const setStatus = useCallback(
    (id: string, status: AIStatus) => setStatusByReport((prev) => ({ ...prev, [id]: status })),
    [],
  );

  /**
   * Fill the empty fields of the report the suggestion was made for, then check
   * the text that results.
   */
  const applySuggestion = useCallback(
    async (id: string, suggestion: Partial<ReportTexts>, textsAtStart: ReportTexts) => {
      if (isFinalStatus(getReport(id)?.status)) return;

      const texts = getTexts(id);
      let isKept = false;
      for (const field of ["findings", "impression"] as const) {
        const text = suggestion[field];
        if (text === undefined || text === texts[field]) continue;
        // One that was emptied while the job ran stays empty.
        if (!texts[field].trim() && texts[field] === textsAtStart[field]) editText(id, field, text);
        else isKept = true;
      }
      if (getOpenId() !== id) toast.info(i18n.t("report:toast.suggestionForOtherReport"));
      else if (isKept) toast.info(i18n.t("report:toast.suggestionNotInserted"));

      const checked = getTexts(id);
      await runQAChecks({
        reportId: id,
        findingsText: checked.findings,
        impressionText: checked.impression,
      });
    },
    [editText, getOpenId, getReport, getTexts, runQAChecks],
  );

  const handleGenerateImpression = useCallback(async () => {
    if (!reportId || isFinal || isGenerating) return;
    const texts = getTexts(reportId);
    if (!texts.findings.trim()) return;

    try {
      const impression = await generateImpression(texts.findings, {
        reportId,
        studyId,
        onStatus: (status) => setStatus(reportId, status),
        imageRefs,
        priorImageRefs,
        includeAllFrames,
      });
      await applySuggestion(reportId, { impression }, texts);
    } catch (error) {
      logger.warn("Failed to generate impression", error);
      setStatus(reportId, "error");
      toast.error(i18n.t("errors:report.generateFailed"));
    }
  }, [
    applySuggestion,
    generateImpression,
    getTexts,
    imageRefs,
    includeAllFrames,
    isFinal,
    isGenerating,
    priorImageRefs,
    reportId,
    setStatus,
    studyId,
  ]);

  const handleAnalyzeImages = useCallback(async () => {
    if (!reportId || isFinal || isGenerating || isAnalyzingImages) return;
    if (imageRefs.length === 0 && priorImageRefs.length === 0) {
      toast.error(i18n.t("errors:report.noImagesToAnalyze"));
      return;
    }

    const texts = getTexts(reportId);
    setImageJobs((prev) => ({ ...prev, [reportId]: true }));
    try {
      const result = await analyzeImages({
        reportId,
        studyId,
        onStatus: (status) => setStatus(reportId, status),
        imageRefs,
        priorImageRefs,
        includeAllFrames,
      });
      await applySuggestion(reportId, result, texts);
      if (getOpenId() === reportId) toast.success(i18n.t("viewer:progress.ai.completed"));
    } catch (error) {
      logger.warn("Failed to analyze images", error);
      setStatus(reportId, "error");
      toast.error(i18n.t("errors:report.generateFailed"));
    } finally {
      setImageJobs((prev) => ({ ...prev, [reportId]: false }));
    }
  }, [
    analyzeImages,
    applySuggestion,
    getOpenId,
    getTexts,
    imageRefs,
    includeAllFrames,
    isAnalyzingImages,
    isFinal,
    isGenerating,
    priorImageRefs,
    reportId,
    setStatus,
    studyId,
  ]);

  const analyzeFrame = useCallback(
    async (imageRef: ImageRef) => {
      if (isAnalyzingFrame || isGenerating) return;
      if (!reportId || !studyId) {
        toast.error(i18n.t("errors:report.noneSelected"));
        return;
      }
      setFrameJobs((prev) => ({ ...prev, [reportId]: true }));
      try {
        const response = await inferenceClient.queueLocalize({
          reportId,
          studyId,
          imageRef,
        });
        const jobId = response.job_id ?? response.jobId;
        if (!jobId) {
          throw new Error("Keine Job-ID erhalten");
        }
        const result = await pollInferenceResult(jobId, (status) => setStatus(reportId, status));
        const newFindings = extractInferenceFindings(result, imageRef) ?? [];
        // A new run on an image replaces the boxes of the previous one.
        updateReport(reportId, (prev) => ({
          ...prev,
          inferenceFindings: [
            ...(prev.inferenceFindings ?? []).filter(({ image }) => !isSameImage(image, imageRef)),
            ...newFindings,
          ],
        }));
        const where = { image: imageRef.stackIndex + 1, series: imageRef.seriesDescription ?? "" };
        if (newFindings.length > 0) {
          toast.success(
            i18n.t("viewer:findings.localized", { count: newFindings.length, ...where }),
          );
        } else {
          toast.info(i18n.t("viewer:findings.noneLocalized", where));
        }
      } catch (error) {
        logger.warn("Frame-Lokalisierung fehlgeschlagen", error);
        setStatus(reportId, "error");
        toast.error(i18n.t("errors:report.frameAnalysisFailed"));
      } finally {
        setFrameJobs((prev) => ({ ...prev, [reportId]: false }));
      }
    },
    [isAnalyzingFrame, isGenerating, reportId, setStatus, studyId, updateReport],
  );

  const suggestion = report?.inferenceSummary;
  const takeSuggestion = useCallback(
    (field: ReportField, mode: SuggestionMode) => {
      if (!reportId || isFinal || !suggestion) return;
      const before = getTexts(reportId)[field];
      if (mode === "append") {
        editText(reportId, field, [before.trim(), suggestion].filter(Boolean).join("\n\n"));
        return;
      }
      editText(reportId, field, suggestion);
      // The replaced text may never have been saved.
      toast.info(i18n.t(`report:toast.${field}Replaced`), {
        action: {
          label: i18n.t("report:toast.undo"),
          onClick: () => editText(reportId, field, (text) => (text === suggestion ? before : text)),
        },
      });
    },
    [editText, getTexts, isFinal, reportId, suggestion],
  );

  return {
    aiStatus,
    isGenerating,
    isAnalyzingImages,
    isAnalyzingFrame,
    generateImpression: handleGenerateImpression,
    analyzeImages: handleAnalyzeImages,
    analyzeFrame,
    takeSuggestion,
  };
}
