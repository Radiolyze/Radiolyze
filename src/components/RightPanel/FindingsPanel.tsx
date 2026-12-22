import { useState, useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Mic, MicOff, Edit3, Save, Sparkles, CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfidenceBar } from "@/components/Common/ConfidenceBar";
import { useASR } from "@/hooks/useASR";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { ReportEditor } from "@/components/Forms/ReportEditor";
import { cn } from "@/lib/utils";
import { useDateFormat } from "@/hooks/useDateFormat";

interface FindingsPanelProps {
  reportId?: string;
  asrLanguage?: string;
  findings: string;
  onFindingsChange: (text: string) => void;
  /** Signed reports show their text and nothing that could change it. */
  isReadOnly?: boolean;
  isSaving?: boolean;
  /** Dictated text, with the report that was open when the recording began. */
  onDictated?: (reportId: string, text: string) => void;
  /** Resolves to whether the text is saved now. */
  onSave?: () => Promise<boolean>;
  onAsrStatusChange?: (status: "idle" | "listening" | "processing", confidence: number) => void;
  onAnalyzeImages?: () => Promise<void>;
  isAnalyzing?: boolean;
}

export function FindingsPanel({
  reportId,
  asrLanguage,
  findings,
  onFindingsChange,
  isReadOnly = false,
  isSaving = false,
  onDictated,
  onSave,
  onAsrStatusChange,
  onAnalyzeImages,
  isAnalyzing,
}: FindingsPanelProps) {
  const { t } = useTranslation("report");
  const { t: tCommon } = useTranslation("common");
  const { formatTime } = useDateFormat();
  const [isEditing, setIsEditing] = useState(false);
  const [showSaved, setShowSaved] = useState(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { status, isRecording, confidence, startRecording, stopRecording } = useASR({
    reportId,
    language: asrLanguage,
  });

  const dictatingForRef = useRef<string | undefined>(undefined);

  const finishDictation = useCallback(async () => {
    const target = dictatingForRef.current;
    const result = await stopRecording();
    if (result && target) {
      onDictated?.(target, `[${formatTime(new Date())}] ${result.text}`);
    }
  }, [stopRecording, onDictated, formatTime]);

  const handleMicClick = useCallback(async () => {
    if (isRecording) {
      await finishDictation();
    } else if (!isReadOnly) {
      dictatingForRef.current = reportId;
      await startRecording();
    }
  }, [finishDictation, isReadOnly, isRecording, reportId, startRecording]);

  // Opening another patient ends the dictation. Whatever is said from then on
  // is about someone else.
  useEffect(() => {
    if (isRecording && dictatingForRef.current !== reportId) void finishDictation();
  }, [finishDictation, isRecording, reportId]);

  useKeyboardShortcuts({
    onToggleMic: handleMicClick,
  });

  useEffect(() => {
    onAsrStatusChange?.(status, confidence);
  }, [status, confidence, onAsrStatusChange]);

  const handleSave = useCallback(async () => {
    if (onSave && !(await onSave())) return;
    setIsEditing(false);
    setShowSaved(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setShowSaved(false), 2000);
  }, [onSave]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  const wordCount = findings.split(/\s+/).filter((w) => w.length > 0).length;

  return (
    <div
      className={cn(
        "flex flex-col border-b border-border transition-all duration-300",
        isRecording && "ring-2 ring-inset ring-destructive/50 animate-record-glow",
      )}
    >
      {/* Header */}
      <div className="panel-header">
        <h3 className="text-sm font-semibold uppercase tracking-wide">{t("findings.title")}</h3>
        <div className="flex items-center gap-2">
          {/* AI Analysis Button */}
          {onAnalyzeImages && (
            <Button
              variant="outline"
              size="sm"
              onClick={onAnalyzeImages}
              disabled={isAnalyzing || status === "processing" || isReadOnly}
              title={t("findings.analyzeImagesHint")}
              className={cn("transition-all", isAnalyzing && "animate-pulse")}
            >
              <Sparkles className={cn("h-4 w-4 mr-1.5", isAnalyzing && "animate-spin")} />
              {isAnalyzing ? t("findings.analyzing") : t("findings.analyzeImages")}
            </Button>
          )}

          {/* Mic Button */}
          <Button
            size="icon"
            className={cn(
              "h-10 w-10 rounded-full transition-all duration-300",
              isRecording
                ? "bg-destructive text-destructive-foreground shadow-[0_0_16px_hsl(var(--destructive)/0.5)]"
                : "bg-primary text-primary-foreground shadow-[0_0_12px_hsl(var(--primary)/0.3)]",
              status === "processing" && "opacity-50 cursor-wait",
            )}
            onClick={handleMicClick}
            disabled={status === "processing" || isAnalyzing || (isReadOnly && !isRecording)}
            title={isRecording ? t("findings.stopDictation") : t("findings.startDictation")}
          >
            {isRecording ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </Button>

          {/* Edit / Save Button */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => (isEditing ? void handleSave() : setIsEditing(true))}
            disabled={isAnalyzing || isReadOnly || isSaving}
          >
            {isEditing && !isReadOnly ? (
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
      </div>

      {/* Recording indicator bar */}
      {isRecording && (
        <div className="px-4 py-2 bg-destructive/10 border-b border-destructive/20 flex items-center gap-2 text-sm text-destructive animate-fade-in">
          <span className="w-2 h-2 rounded-full bg-destructive animate-pulse" />
          {t("findings.recording")}
        </div>
      )}

      {/* ASR processing status */}
      {status === "processing" && (
        <div className="px-4 py-2 bg-info/10 border-b border-border flex items-center gap-2 text-sm text-info animate-fade-in">
          <div className="w-4 h-4 border-2 border-info border-t-transparent rounded-full spinner" />
          {t("findings.processing")}
        </div>
      )}

      {/* Confidence Bar */}
      {confidence > 0 && status === "idle" && (
        <div className="px-4 py-2 bg-panel-secondary/50 border-b border-border animate-fade-in">
          <ConfidenceBar value={confidence} label={t("ai.confidence")} size="sm" />
        </div>
      )}

      {/* Content */}
      <div className="flex-1 overflow-hidden min-h-[200px] max-h-[300px]">
        {isEditing && !isReadOnly ? (
          <div className="animate-fade-in h-full">
            <ReportEditor
              value={findings}
              onChange={onFindingsChange}
              placeholder={t("findings.placeholder")}
              className="h-full min-h-[200px]"
              ariaLabel={t("findings.title")}
            />
          </div>
        ) : (
          <div className="h-full p-4 overflow-y-auto animate-fade-in">
            {findings ? (
              <p className="text-sm whitespace-pre-wrap leading-relaxed">{findings}</p>
            ) : (
              <p className="text-sm text-muted-foreground italic">{t("findings.placeholder")}</p>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-2 border-t border-border bg-panel-tertiary/30 flex items-center justify-between text-xs text-muted-foreground">
        <span>{t("findings.wordCount", { count: wordCount })}</span>
        <div className="flex items-center gap-3">
          {showSaved && (
            <span className="flex items-center gap-1 text-success animate-fade-in transition-opacity duration-500">
              <CheckCircle className="h-3 w-3" />
              {tCommon("actions.saved", "Gespeichert")}
            </span>
          )}
          <span className="opacity-50">Ctrl+M</span>
        </div>
      </div>
    </div>
  );
}
