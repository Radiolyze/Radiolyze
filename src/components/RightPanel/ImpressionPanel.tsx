import { useState, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  Sparkles,
  Edit3,
  Save,
  AlertTriangle,
  Download,
  ChevronDown,
  CheckCircle,
  CornerDownLeft,
  Replace,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusBadge } from "@/components/Common/StatusBadge";
import type { ReportField } from "@/hooks/reporting/useReportStore";
import type { SuggestionMode } from "@/hooks/workspace/useWorkspaceInference";
import type { ImageRef, QAStatus, ReportStatus } from "@/types/radiology";
import { ReportEditor } from "@/components/Forms/ReportEditor";
import { ApprovalDialog } from "@/components/Forms/ApprovalDialog";
import { Switch } from "@/components/ui/switch";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { isFinalStatus } from "@/lib/reportStatus";
import { cn } from "@/lib/utils";

interface ImpressionPanelProps {
  reportId?: string;
  /** Whose report this is; shown before signing. */
  reportSubject?: string;
  impression: string;
  findings: string;
  qaStatus: QAStatus;
  qaWarnings: string[];
  /** Lifecycle status of the report; a finalized one can no longer be approved. */
  reportStatus?: ReportStatus;
  approvedBy?: string;
  approvedAt?: string;
  inferenceStatus?: string;
  inferenceSummary?: string;
  isInferenceFromImages?: boolean;
  inferenceConfidence?: number;
  inferenceModelVersion?: string;
  inferenceJobId?: string;
  inferenceCompletedAt?: string;
  inferenceImageRefs?: ImageRef[];
  inferenceEvidenceIndices?: number[];
  inferenceMetadata?: Record<string, unknown>;
  onEvidenceSelect?: (ref: ImageRef) => void;
  useAllFrames?: boolean;
  onUseAllFramesChange?: (nextValue: boolean) => void;
  onImpressionChange: (text: string) => void;
  onGenerateImpression: () => Promise<void>;
  onTakeSuggestion?: (field: ReportField, mode: SuggestionMode) => void;
  onApprove: (signature?: string) => void;
  /** Critical findings nobody has acknowledged; the backend refuses to sign them. */
  hasOpenCriticalFindings?: boolean;
  /** Saves both texts. Resolves to whether they are saved now. */
  onSave?: () => Promise<boolean>;
  hasUnsavedChanges?: boolean;
  isSaving?: boolean;
  onExportSr?: (format: "json" | "dicom") => void;
  isGenerating?: boolean;
}

export function ImpressionPanel({
  reportId,
  reportSubject,
  impression,
  findings,
  qaStatus,
  qaWarnings,
  reportStatus,
  approvedBy,
  approvedAt,
  inferenceStatus,
  inferenceSummary,
  isInferenceFromImages = false,
  inferenceConfidence,
  inferenceModelVersion,
  inferenceJobId,
  inferenceCompletedAt,
  inferenceImageRefs,
  inferenceEvidenceIndices,
  inferenceMetadata,
  onEvidenceSelect,
  useAllFrames,
  onUseAllFramesChange,
  onImpressionChange,
  onGenerateImpression,
  onTakeSuggestion,
  onApprove,
  hasOpenCriticalFindings = false,
  onSave,
  hasUnsavedChanges = false,
  isSaving = false,
  onExportSr,
  isGenerating = false,
}: ImpressionPanelProps) {
  const { t } = useTranslation("report");
  const { t: tCommon } = useTranslation("common");
  const { formatDate, formatTime } = useDateFormat();
  const [isEditing, setIsEditing] = useState(false);
  const hasInferenceResult = Boolean(
    inferenceSummary ||
    inferenceStatus ||
    inferenceModelVersion ||
    inferenceConfidence !== undefined ||
    inferenceCompletedAt,
  );

  const evidenceRefs = useMemo(() => {
    if (!inferenceImageRefs || inferenceImageRefs.length === 0) {
      return [];
    }
    if (!inferenceEvidenceIndices || inferenceEvidenceIndices.length === 0) {
      return inferenceImageRefs;
    }
    const mapped = inferenceEvidenceIndices
      .map((index) => inferenceImageRefs[index - 1])
      .filter((ref): ref is ImageRef => Boolean(ref));
    return mapped.length > 0 ? mapped : inferenceImageRefs;
  }, [inferenceEvidenceIndices, inferenceImageRefs]);

  const inferenceMeta = useMemo(() => {
    if (!inferenceMetadata) return null;
    return inferenceMetadata;
  }, [inferenceMetadata]);

  const schemaName =
    typeof inferenceMeta?.schema_name === "string" ? inferenceMeta.schema_name : undefined;
  const schemaVersion =
    typeof inferenceMeta?.schema_version === "string" ? inferenceMeta.schema_version : undefined;
  const schemaValid =
    typeof inferenceMeta?.json_schema_valid === "boolean"
      ? inferenceMeta.json_schema_valid
      : undefined;
  const schemaError =
    typeof inferenceMeta?.json_error === "string" ? inferenceMeta.json_error : undefined;
  const evidenceMissing = inferenceMeta?.evidence_missing === true;
  // The backend records invented demo text under a "mock-" model name; the
  // provider also covers results stored before it did.
  const isMockResult =
    inferenceMeta?.provider === "mock" || Boolean(inferenceModelVersion?.startsWith("mock-"));
  const promptMeta =
    inferenceMeta?.prompt && typeof inferenceMeta.prompt === "object"
      ? (inferenceMeta.prompt as Record<string, unknown>)
      : null;
  const systemPrompt =
    promptMeta?.system && typeof promptMeta.system === "object"
      ? (promptMeta.system as Record<string, unknown>)
      : null;
  const taskPrompt =
    promptMeta?.task && typeof promptMeta.task === "object"
      ? (promptMeta.task as Record<string, unknown>)
      : null;
  const systemPromptLabel =
    typeof systemPrompt?.name === "string"
      ? `${systemPrompt.name}${systemPrompt.version ? ` v${systemPrompt.version}` : ""}`
      : undefined;
  const taskPromptLabel =
    typeof taskPrompt?.name === "string"
      ? `${taskPrompt.name}${taskPrompt.version ? ` v${taskPrompt.version}` : ""}`
      : undefined;

  const resolvedInferenceStatus = inferenceStatus || (inferenceSummary ? "finished" : undefined);
  const inferenceStatusLabel: Record<string, { label: string; className: string }> = {
    queued: {
      label: t("ai.status.queued"),
      className: "bg-warning/10 text-warning border-warning/30",
    },
    started: { label: t("ai.status.running"), className: "bg-info/10 text-info border-info/30" },
    finished: {
      label: t("ai.status.completed"),
      className: "bg-success/10 text-success border-success/30",
    },
    failed: {
      label: t("ai.status.failed"),
      className: "bg-destructive/10 text-destructive border-destructive/30",
    },
  };

  const isFinalized = isFinalStatus(reportStatus);

  const handleSave = useCallback(async () => {
    if (onSave && !(await onSave())) return;
    setIsEditing(false);
  }, [onSave]);

  const handleRegenerate = useCallback(() => {
    onGenerateImpression();
  }, [onGenerateImpression]);

  const canApprove =
    Boolean(findings.trim() && impression.trim()) &&
    qaStatus !== "fail" &&
    !hasOpenCriticalFindings &&
    !isGenerating &&
    !isSaving &&
    !isFinalized;

  // The dialog is remembered with the report it was opened for, so that it can
  // never be confirmed for the next one.
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const setApprovalOpen = useCallback(
    (isOpen: boolean) => setApprovingId(isOpen ? (reportId ?? "") : null),
    [reportId],
  );
  useKeyboardShortcuts({ onApprove: () => canApprove && setApprovalOpen(true) });

  // The model's text is not in the report until someone puts it there. Demo
  // text has no business there at all.
  const texts = { findings, impression };
  const suggestionFields: ReportField[] =
    !inferenceSummary || isMockResult || isFinalized || isGenerating
      ? []
      : (isInferenceFromImages
          ? (["findings", "impression"] as const)
          : (["impression"] as const)
        ).filter((field) => !texts[field].includes(inferenceSummary));

  const approvedTimestamp = approvedAt
    ? `${formatDate(approvedAt)} ${formatTime(approvedAt)}`
    : undefined;

  let finalizedNotice = t("approval.finalized");
  if (approvedBy && approvedTimestamp) {
    finalizedNotice = t("approval.finalizedByAt", {
      approver: approvedBy,
      date: approvedTimestamp,
    });
  } else if (approvedBy) {
    finalizedNotice = t("approval.finalizedBy", { approver: approvedBy });
  } else if (approvedTimestamp) {
    finalizedNotice = t("approval.finalizedAt", { date: approvedTimestamp });
  }

  return (
    <div className="flex flex-col flex-1">
      {/* Header */}
      <div className="panel-header">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-wide">{t("impression.title")}</h3>
          <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 text-xs">
            <Sparkles className="h-3 w-3 mr-1" />
            {t("impression.aiDraft")}
          </Badge>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => (isEditing ? void handleSave() : setIsEditing(true))}
          disabled={isGenerating || isFinalized || isSaving}
        >
          {isEditing && !isFinalized ? (
            <>
              <Save className="h-4 w-4 mr-1.5" />
              {tCommon("actions.save")}
            </>
          ) : (
            <>
              <Edit3 className="h-4 w-4 mr-1.5" />
              {tCommon("actions.edit")}
            </>
          )}
        </Button>
      </div>

      {/* QA Status */}
      <div className="px-4 py-2 border-b border-border flex items-center justify-between bg-panel-secondary/30">
        <StatusBadge status={qaStatus} size="sm" />
        {isGenerating && (
          <span className="text-xs text-muted-foreground flex items-center gap-1.5">
            <div className="w-3 h-3 border-2 border-primary border-t-transparent rounded-full spinner" />
            {t("impression.generating")}
          </span>
        )}
      </div>

      {/* QA Warnings */}
      {qaWarnings.length > 0 && (
        <div className="px-4 py-2 bg-warning/5 border-b border-warning/20 space-y-1">
          {qaWarnings.map((warning, idx) => (
            <div key={idx} className="flex items-start gap-2 text-xs text-warning">
              <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />
              <span>{warning}</span>
            </div>
          ))}
        </div>
      )}

      {/* Inference Result */}
      {hasInferenceResult && (
        <div className="px-4 py-2 border-b border-border bg-panel-secondary/20 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t("inference.title")}
            </span>
            {resolvedInferenceStatus && inferenceStatusLabel[resolvedInferenceStatus] && (
              <Badge
                variant="outline"
                className={cn(
                  "text-[10px] px-1.5 py-0",
                  inferenceStatusLabel[resolvedInferenceStatus].className,
                )}
              >
                {inferenceStatusLabel[resolvedInferenceStatus].label}
              </Badge>
            )}
          </div>
          {isMockResult && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 px-2 py-1.5 text-xs text-warning"
            >
              <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />
              <span>{t("inference.mockResult")}</span>
            </div>
          )}
          <div className="text-xs text-muted-foreground space-y-1">
            <div>{t("inference.modelVersion", { version: inferenceModelVersion || "n/a" })}</div>
            {inferenceConfidence !== undefined && (
              <div>
                {t("inference.confidence", { value: Math.round(inferenceConfidence * 100) })}
              </div>
            )}
            {inferenceCompletedAt && (
              <div>
                {t("inference.completedAt", {
                  time: `${formatDate(inferenceCompletedAt)} ${formatTime(inferenceCompletedAt)}`,
                })}
              </div>
            )}
            {inferenceJobId && <div>Job: {inferenceJobId.slice(0, 8)}...</div>}
            {(schemaName || schemaVersion || schemaValid !== undefined) && (
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  {t("inference.schema")}: {schemaName ?? "n/a"}
                  {schemaVersion ? ` v${schemaVersion}` : ""}
                </span>
                {schemaValid !== undefined && (
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-[10px] px-1.5 py-0",
                      schemaValid
                        ? "bg-success/10 text-success border-success/30"
                        : "bg-warning/10 text-warning border-warning/30",
                    )}
                  >
                    {schemaValid ? t("inference.schemaValid") : t("inference.schemaInvalid")}
                  </Badge>
                )}
              </div>
            )}
            {schemaError && (
              <div className="text-warning">
                {t("inference.schemaError", { error: schemaError })}
              </div>
            )}
            {systemPromptLabel && (
              <div>
                {t("inference.promptSystem")}: {systemPromptLabel}
              </div>
            )}
            {taskPromptLabel && (
              <div>
                {t("inference.promptTask")}: {taskPromptLabel}
              </div>
            )}
            {evidenceMissing && (
              <div className="text-warning">{t("inference.evidenceMissing")}</div>
            )}
          </div>
          {inferenceSummary ? (
            <p className="text-sm text-foreground whitespace-pre-wrap">{inferenceSummary}</p>
          ) : (
            <p className="text-xs text-muted-foreground">{t("inference.summary")}: -</p>
          )}
          {suggestionFields.map((field) => (
            <div key={field} className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onTakeSuggestion?.(field, "append")}
              >
                <CornerDownLeft className="h-4 w-4 mr-1.5" />
                {t(`inference.insert.${field}`)}
              </Button>
              {texts[field].trim() && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onTakeSuggestion?.(field, "replace")}
                >
                  <Replace className="h-4 w-4 mr-1.5" />
                  {t(`inference.replace.${field}`)}
                </Button>
              )}
            </div>
          ))}
          {evidenceRefs.length > 0 && (
            <div className="border-t border-border pt-2">
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">
                {t("inference.evidence", { count: evidenceRefs.length })}
              </div>
              <div className="space-y-1">
                {evidenceRefs.map((ref) => (
                  <Button
                    key={`${ref.instanceId}-${ref.frameIndex}-${ref.stackIndex}`}
                    variant="ghost"
                    size="sm"
                    className="h-auto w-full justify-start px-2 py-1 text-xs"
                    onClick={() => onEvidenceSelect?.(ref)}
                    disabled={!onEvidenceSelect}
                  >
                    <span className="truncate">
                      {ref.instanceId.slice(0, 8)}… ·{" "}
                      {t("inference.frame", { frame: ref.frameIndex })}
                    </span>
                  </Button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Content */}
      <div className="flex-1 overflow-hidden min-h-[200px]">
        {isEditing && !isFinalized ? (
          <ReportEditor
            value={impression}
            onChange={onImpressionChange}
            placeholder={t("impression.placeholder")}
            className="h-full min-h-[200px]"
            ariaLabel={t("impression.title")}
          />
        ) : (
          <div className="h-full p-4 overflow-y-auto">
            {isGenerating ? (
              <div className="flex flex-col items-center justify-center h-full gap-4 text-muted-foreground">
                <div className="w-8 h-8 border-3 border-primary border-t-transparent rounded-full spinner" />
                <p className="text-sm">{t("impression.generating")}</p>
              </div>
            ) : impression ? (
              <p className="text-sm whitespace-pre-wrap leading-relaxed">{impression}</p>
            ) : (
              <p className="text-sm text-muted-foreground italic">{t("impression.empty")}</p>
            )}
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="p-4 border-t border-border bg-panel-secondary/30 space-y-2">
        <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-card px-3 py-2 text-xs">
          <div>
            <div className="font-medium text-foreground">{t("inference.useAllFrames")}</div>
            <div className="text-muted-foreground">{t("inference.useAllFramesHelp")}</div>
          </div>
          <Switch
            checked={Boolean(useAllFrames)}
            onCheckedChange={(value) => onUseAllFramesChange?.(value)}
            disabled={!onUseAllFramesChange || isGenerating || isFinalized}
          />
        </div>
        {isFinalized && (
          <div
            data-testid="impression-finalized-notice"
            className="flex items-start gap-2 rounded-md border border-success/30 bg-success/10 px-3 py-2 text-xs text-success"
          >
            <CheckCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <span>{finalizedNotice}</span>
          </div>
        )}
        {hasOpenCriticalFindings && !isFinalized && (
          <p className="text-xs text-destructive">{t("criticalFinding.blocksSigning")}</p>
        )}
        <ApprovalDialog
          key={reportId}
          open={approvingId === (reportId ?? "")}
          onOpenChange={setApprovalOpen}
          onConfirm={onApprove}
          subject={reportSubject}
          texts={texts}
          hasUnsavedChanges={hasUnsavedChanges}
          disabled={!canApprove}
          triggerLabel={isFinalized ? t("approval.approved") : t("approval.approve")}
        />

        {onExportSr && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="w-full justify-between"
                disabled={!impression && !findings}
              >
                <span className="flex items-center">
                  <Download className="h-4 w-4 mr-1.5" />
                  {t("export.dicomSr")}
                </span>
                <ChevronDown className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => onExportSr("dicom")}>
                DICOM SR (Binary)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onExportSr("json")}>
                DICOM SR (JSON)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={handleRegenerate}
            disabled={isGenerating || !findings || isFinalized}
          >
            <Sparkles className="h-4 w-4 mr-1.5" />
            {t(inferenceSummary ? "impression.regenerate" : "impression.generate")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={() => void handleSave()}
            disabled={!hasUnsavedChanges || isSaving || isFinalized}
          >
            <Save className="h-4 w-4 mr-1.5" />
            {tCommon("actions.save")}
          </Button>
        </div>
      </div>

      {/* Footer hint */}
      <div className="px-4 py-2 border-t border-border text-xs text-muted-foreground text-center">
        {t("impression.approveHint")}
      </div>
    </div>
  );
}
