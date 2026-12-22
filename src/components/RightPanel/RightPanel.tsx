import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { CriticalFindingBanner } from "./CriticalFindingBanner";
import { FindingsPanel } from "./FindingsPanel";
import { ImpressionPanel } from "./ImpressionPanel";
import { QAChecklist } from "./QAChecklist";
import { AddendumPanel } from "./AddendumPanel";
import { DraftNotice } from "./DraftNotice";
import { TemplatesPanel } from "./TemplatesPanel";
import { GuidelinesPanel } from "./GuidelinesPanel";
import { ReportDiffPanel } from "./ReportDiffPanel";
import type { ReportField, ReportTexts } from "@/hooks/reporting/useReportStore";
import { isOpenAlert } from "@/hooks/reporting/useCriticalFindings";
import { isFinalStatus } from "@/lib/reportStatus";
import type { CriticalAlert } from "@/services/reportClient";
import type { SuggestionMode } from "@/hooks/workspace/useWorkspaceInference";
import type { AutoSaveStatus } from "@/hooks/useAutoSave";
import type { ImageRef, Report, QACheck, ReportTemplate } from "@/types/radiology";

interface RightPanelProps {
  report: Report;
  /** Whose report this is; shown before signing. */
  reportSubject?: string;
  /** ASR input language (BCP-47), e.g. from user preferences. */
  asrLanguage?: string;
  /** The text on screen. */
  findings: string;
  impression: string;
  /** The part of it that is not saved. */
  unsaved?: Partial<ReportTexts>;
  /** The saved text is no longer the one the user started from. */
  hasConflict?: boolean;
  /** Set while there is no report to edit; a signed one is read-only by itself. */
  isReadOnly?: boolean;
  isSaving?: boolean;
  qaChecks: QACheck[];
  criticalAlerts?: CriticalAlert[];
  /** The saved text could not be checked for critical findings. */
  isCriticalUnchecked?: boolean;
  onRecheckCritical?: () => void;
  onAcknowledgeCritical?: (alertId: string, name?: string) => void;
  isGeneratingImpression: boolean;
  isAnalyzingImages?: boolean;
  autoSaveStatus?: AutoSaveStatus;
  onFindingsChange: (text: string) => void;
  onImpressionChange: (text: string) => void;
  onGenerateImpression: () => Promise<void>;
  onTakeSuggestion?: (field: ReportField, mode: SuggestionMode) => void;
  onAnalyzeImages?: () => Promise<void>;
  onApprove: (signature?: string) => void;
  /** Resolves to whether the text is saved now. */
  onSave?: () => Promise<boolean>;
  onKeepDraft?: () => void;
  onDiscardDraft?: () => void;
  onDictated?: (reportId: string, text: string) => void;
  onAddAddendum?: (text: string, author?: string) => Promise<boolean>;
  onAsrStatusChange?: (status: "idle" | "listening" | "processing", confidence: number) => void;
  onExportSr?: (format: "json" | "dicom") => void;
  onEvidenceSelect?: (ref: ImageRef) => void;
  useAllFrames?: boolean;
  onUseAllFramesChange?: (nextValue: boolean) => void;
}

/** Auto-save states that carry a label, resolved as `report:autoSave.<status>`. */
const AUTO_SAVE_LABELLED: AutoSaveStatus[] = ["saving", "saved", "conflict", "error"];

const AUTO_SAVE_COLORS: Record<AutoSaveStatus, string> = {
  idle: "",
  saving: "text-muted-foreground",
  saved: "text-green-500",
  conflict: "text-yellow-500",
  error: "text-destructive",
};

const NOTHING_UNSAVED: Partial<ReportTexts> = {};
const NO_ALERTS: CriticalAlert[] = [];

export function RightPanel({
  report,
  reportSubject,
  asrLanguage,
  findings,
  impression,
  unsaved = NOTHING_UNSAVED,
  hasConflict = false,
  isReadOnly = false,
  isSaving = false,
  qaChecks,
  criticalAlerts = NO_ALERTS,
  isCriticalUnchecked,
  onRecheckCritical,
  onAcknowledgeCritical,
  isGeneratingImpression,
  isAnalyzingImages,
  autoSaveStatus,
  onFindingsChange,
  onImpressionChange,
  onGenerateImpression,
  onTakeSuggestion,
  onAnalyzeImages,
  onApprove,
  onSave,
  onKeepDraft,
  onDiscardDraft,
  onDictated,
  onAddAddendum,
  onAsrStatusChange,
  onExportSr,
  onEvidenceSelect,
  useAllFrames,
  onUseAllFramesChange,
}: RightPanelProps) {
  const { t } = useTranslation("common");
  const isFinal = isFinalStatus(report.status);
  const isLocked = isReadOnly || isFinal;
  // What was signed is what is saved, whatever a draft here still says.
  const shownFindings = isFinal ? report.findingsText : findings;
  const shownImpression = isFinal ? report.impressionText : impression;
  const handleApplyTemplate = useCallback(
    (template: ReportTemplate) => {
      const templateText = template.sections.map((section) => `${section}:\n`).join("\n");
      const merged = findings ? `${findings}\n\n${templateText}` : templateText;
      onFindingsChange(merged);
    },
    [findings, onFindingsChange],
  );

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {autoSaveStatus && AUTO_SAVE_LABELLED.includes(autoSaveStatus) && (
        <div className={`px-3 py-1 text-xs ${AUTO_SAVE_COLORS[autoSaveStatus]}`}>
          {t(`autoSave.${autoSaveStatus}`)}
        </div>
      )}
      <CriticalFindingBanner
        key={report.id}
        alerts={criticalAlerts}
        isUnchecked={isCriticalUnchecked}
        onRecheck={() => onRecheckCritical?.()}
        onAcknowledge={(alertId, name) => onAcknowledgeCritical?.(alertId, name)}
      />
      <DraftNotice
        unsaved={unsaved}
        saved={{ findings: report.findingsText, impression: report.impressionText }}
        isFinal={isFinal}
        hasConflict={hasConflict}
        onKeep={() => onKeepDraft?.()}
        onDiscard={() => onDiscardDraft?.()}
      />
      <FindingsPanel
        reportId={report.id}
        asrLanguage={asrLanguage}
        findings={shownFindings}
        onFindingsChange={onFindingsChange}
        isReadOnly={isLocked}
        isSaving={isSaving}
        onDictated={onDictated}
        onSave={onSave}
        onAsrStatusChange={onAsrStatusChange}
        onAnalyzeImages={onAnalyzeImages}
        isAnalyzing={isAnalyzingImages}
      />

      <div className="flex-1 overflow-y-auto">
        <ImpressionPanel
          reportId={report.id}
          reportSubject={reportSubject}
          impression={shownImpression}
          findings={shownFindings}
          qaStatus={report.qaStatus}
          qaWarnings={report.qaWarnings}
          reportStatus={report.status}
          approvedBy={report.approvedBy}
          approvedAt={report.approvedAt}
          inferenceStatus={report.inferenceStatus}
          inferenceSummary={report.inferenceSummary}
          isInferenceFromImages={report.isInferenceFromImages}
          inferenceConfidence={report.inferenceConfidence}
          inferenceModelVersion={report.inferenceModelVersion}
          inferenceJobId={report.inferenceJobId}
          inferenceCompletedAt={report.inferenceCompletedAt}
          inferenceImageRefs={report.inferenceImageRefs}
          inferenceEvidenceIndices={report.inferenceEvidenceIndices}
          inferenceMetadata={report.inferenceMetadata}
          onEvidenceSelect={onEvidenceSelect}
          useAllFrames={useAllFrames}
          onUseAllFramesChange={onUseAllFramesChange}
          onImpressionChange={onImpressionChange}
          onGenerateImpression={onGenerateImpression}
          onTakeSuggestion={onTakeSuggestion}
          onApprove={onApprove}
          hasOpenCriticalFindings={criticalAlerts.some(isOpenAlert)}
          onSave={onSave}
          hasUnsavedChanges={Object.keys(unsaved).length > 0}
          isSaving={isSaving}
          onExportSr={onExportSr}
          isGenerating={isGeneratingImpression}
        />

        <QAChecklist checks={qaChecks} isLoading={report.qaStatus === "checking"} />

        {onAddAddendum && (
          <AddendumPanel
            reportId={report.id}
            addenda={report.addenda ?? []}
            isFinal={isFinal}
            isSaving={isSaving}
            onAdd={onAddAddendum}
          />
        )}

        {!isLocked && <TemplatesPanel onApplyTemplate={handleApplyTemplate} />}

        <GuidelinesPanel />

        <ReportDiffPanel
          patientId={report.patientId}
          currentReportId={report.id}
          currentFindings={shownFindings}
          currentImpression={shownImpression}
        />
      </div>
    </div>
  );
}
