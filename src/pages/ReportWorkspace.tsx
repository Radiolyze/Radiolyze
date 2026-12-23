import i18n from "@/i18n";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import type { QueueItem } from "@/types/radiology";
import { LeftSidebar } from "@/components/Sidebar/LeftSidebar";
import { ComparisonViewer } from "@/components/Viewer/ComparisonViewer";
import { RightPanel } from "@/components/RightPanel/RightPanel";
import { WorkspacePlaceholder } from "@/components/Workspace/WorkspacePlaceholder";
import { useCriticalFindings } from "@/hooks/reporting/useCriticalFindings";
import { useReport } from "@/hooks/useReport";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useUserPreferences } from "@/hooks/useUserPreferences";
import { useAsrStatus } from "@/hooks/workspace/useAsrStatus";
import { useReportActions } from "@/hooks/workspace/useReportActions";
import { useWorkspaceImageRefs } from "@/hooks/workspace/useWorkspaceImageRefs";
import { useWorkspaceInference } from "@/hooks/workspace/useWorkspaceInference";
import { useWorkspacePriors } from "@/hooks/workspace/useWorkspacePriors";
import { useWorkspaceQueue } from "@/hooks/workspace/useWorkspaceQueue";
import { useWorkspaceSelection } from "@/hooks/workspace/useWorkspaceSelection";
import { logger } from "@/lib/logger";
import { isFinalStatus } from "@/lib/reportStatus";
import { ReportWorkspaceView } from "./ReportWorkspaceView";

const reportNotInWorklist = () => toast.error(i18n.t("errors:report.notInWorklist"));

export const ReportWorkspace = () => {
  const { preferences } = useUserPreferences();
  const [useAllFrames, setUseAllFrames] = useState(false);

  // `?report=` is a one-time request; left in the address, a reload would go
  // back to that patient after the user has moved on.
  const [searchParams, setSearchParams] = useSearchParams();
  const [initialReportId] = useState(() => searchParams.get("report"));
  useEffect(() => {
    if (initialReportId) setSearchParams({}, { replace: true });
  }, [initialReportId, setSearchParams]);

  const {
    queueItems,
    isLoading: isQueueLoading,
    wsConnected,
    getReportStatus,
    updateReport: updateQueueReport,
    remainingCount,
    loadMore,
    isLoadingMore,
  } = useWorkspaceQueue(initialReportId);

  const reporting = useReport(updateQueueReport);
  const { report, texts, openReport, syncReports, refreshReport, editText } = reporting;
  const reportId = report?.id;

  // The worklist may have been loaded a while ago, so ask for the current copy.
  const loadCurrentReport = useCallback(
    (id: string) => {
      refreshReport(id).catch((error) => logger.warn("Failed to reload the report", error));
    },
    [refreshReport],
  );

  const handleSelectItem = useCallback(
    (item: QueueItem) => {
      openReport(item.report);
      loadCurrentReport(item.report.id);
    },
    [loadCurrentReport, openReport],
  );

  // A reload of the worklist may bring a newer copy of a report that is open.
  useEffect(() => {
    syncReports(queueItems.map((item) => item.report));
  }, [queueItems, syncReports]);

  const { selectedQueueItem, selectedSeries, selectQueueItem, selectSeries } =
    useWorkspaceSelection({
      queueItems,
      initialReportId,
      onInitialReportMissing: reportNotInWorklist,
      onSelectItem: handleSelectItem,
    });

  const { priorStudies, priorStudiesForViewer, priorStudyDateBySeries } = useWorkspacePriors(
    selectedQueueItem?.patient.id,
    selectedQueueItem?.study.id,
  );

  const {
    imageRefs,
    priorImageRefs,
    evidenceSelection,
    setImageRefs,
    setPriorImageRefs,
    selectEvidence,
  } = useWorkspaceImageRefs({
    studyId: selectedQueueItem?.study.id,
    currentStudyDate: selectedQueueItem?.study.studyDate,
    priorStudyDateBySeries,
    reportId,
  });

  const liveStatus = report ? getReportStatus(report.id) : undefined;

  // A finalize by someone else only reaches this tab over the WebSocket, so the
  // panel has to see the live status rather than the one from the last fetch.
  // Nothing leads back from there, so an older event cannot reopen a report.
  const liveReport = useMemo(() => {
    if (!report || isFinalStatus(report.status)) return report;
    if (!liveStatus?.status || liveStatus.status === report.status) return report;
    return { ...report, status: liveStatus.status };
  }, [report, liveStatus?.status]);

  // The event says that it was signed, not by whom or which text.
  const isSignatureMissing = isFinalStatus(liveReport?.status) && !report?.approvedAt;
  useEffect(() => {
    if (reportId && isSignatureMissing) loadCurrentReport(reportId);
  }, [isSignatureMissing, loadCurrentReport, reportId]);

  const inference = useWorkspaceInference({
    report: liveReport,
    store: reporting,
    studyId: selectedQueueItem?.study.id,
    imageRefs,
    priorImageRefs,
    includeAllFrames: useAllFrames,
    generateImpression: reporting.generateImpression,
    analyzeImages: reporting.analyzeImages,
    runQAChecks: reporting.runQAChecks,
    liveAiStatus: liveStatus?.aiStatus,
  });

  const critical = useCriticalFindings(reportId, report?.version);

  const { approve, acknowledgeCritical, save, addAddendum, exportStructuredReport } =
    useReportActions({
      critical,
      report: liveReport,
      hasConflict: reporting.hasConflict,
      getReport: reporting.getReport,
      saveReport: reporting.saveReport,
      approveReport: reporting.approveReport,
      addAddendum: reporting.addAddendum,
      runQAChecks: reporting.runQAChecks,
    });

  const setFindings = useCallback(
    (text: string) => reportId && editText(reportId, "findings", text),
    [editText, reportId],
  );
  const setImpression = useCallback(
    (text: string) => reportId && editText(reportId, "impression", text),
    [editText, reportId],
  );
  // Not `setFindings`: the dictation may belong to a report that is no longer open.
  const appendDictation = useCallback(
    (id: string, text: string) =>
      editText(id, "findings", (findings) => (findings ? `${findings}\n\n${text}` : text)),
    [editText],
  );

  const asr = useAsrStatus();

  useKeyboardShortcuts({ onSave: save });

  if (!report || !selectedQueueItem) {
    return (
      <WorkspacePlaceholder
        queueItems={queueItems}
        isQueueLoading={isQueueLoading}
        wsConnected={wsConnected}
        onSelectQueueItem={selectQueueItem}
        onSelectSeries={selectSeries}
      />
    );
  }

  return (
    <ReportWorkspaceView
      leftSidebar={
        <LeftSidebar
          patient={selectedQueueItem.patient}
          study={selectedQueueItem.study}
          queueItems={queueItems}
          selectedQueueItemId={selectedQueueItem.id}
          selectedSeriesId={selectedSeries?.id || null}
          onSelectQueueItem={selectQueueItem}
          onSelectSeries={selectSeries}
          priorStudies={priorStudies}
          wsConnected={wsConnected}
          remainingCount={remainingCount}
          onLoadMore={loadMore}
          isLoadingMore={isLoadingMore}
        />
      }
      viewer={
        <ComparisonViewer
          currentSeries={selectedSeries}
          currentStudy={selectedQueueItem.study}
          priorStudies={priorStudiesForViewer}
          progress={{
            asrStatus: liveStatus?.asrStatus || asr.status,
            asrConfidence: liveStatus?.asrConfidence ?? asr.confidence,
            aiStatus: inference.aiStatus,
            qaStatus: report.qaStatus,
          }}
          onImageRefsChange={setImageRefs}
          onPriorImageRefsChange={setPriorImageRefs}
          evidenceSelection={evidenceSelection}
          findings={report.inferenceFindings ?? []}
          onAnalyzeFrame={inference.analyzeFrame}
          isAnalyzingFrame={inference.isAnalyzingFrame}
        />
      }
      rightPanel={
        <RightPanel
          report={liveReport ?? report}
          reportSubject={[
            selectedQueueItem.patient.name,
            selectedQueueItem.patient.mrn,
            selectedQueueItem.study.studyDescription,
          ].join(" · ")}
          asrLanguage={preferences.asrLanguage}
          findings={texts.findings}
          impression={texts.impression}
          unsaved={reporting.unsaved}
          hasConflict={reporting.hasConflict}
          isSaving={reporting.isSaving}
          qaChecks={reporting.qaChecks}
          criticalAlerts={critical.alerts}
          isCriticalUnchecked={critical.isUnchecked}
          onRecheckCritical={() => void critical.recheck()}
          onAcknowledgeCritical={acknowledgeCritical}
          isGeneratingImpression={inference.isGenerating}
          isAnalyzingImages={inference.isAnalyzingImages}
          onFindingsChange={setFindings}
          onImpressionChange={setImpression}
          onGenerateImpression={inference.generateImpression}
          onTakeSuggestion={inference.takeSuggestion}
          onAnalyzeImages={inference.analyzeImages}
          onApprove={approve}
          onSave={save}
          onKeepDraft={() => reporting.keepDraft(report.id)}
          onDiscardDraft={() => reporting.discardDraft(report.id)}
          onDictated={appendDictation}
          onAddAddendum={addAddendum}
          onExportSr={exportStructuredReport}
          onEvidenceSelect={selectEvidence}
          useAllFrames={useAllFrames}
          onUseAllFramesChange={setUseAllFrames}
          onAsrStatusChange={asr.handleStatusChange}
        />
      }
    />
  );
};
