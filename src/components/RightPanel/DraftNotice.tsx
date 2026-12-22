import { useTranslation } from "react-i18next";
import { AlertTriangle, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReportTexts } from "@/hooks/reporting/useReportStore";

interface DraftNoticeProps {
  /** Text the server does not have. */
  unsaved: Partial<ReportTexts>;
  /** The same fields as the server has them. */
  saved: ReportTexts;
  isFinal: boolean;
  hasConflict: boolean;
  onKeep: () => void;
  onDiscard: () => void;
}

/**
 * Says when text on screen is not saved, and lets the user decide when the
 * saved report has moved on in the meantime.
 */
export function DraftNotice({
  unsaved,
  saved,
  isFinal,
  hasConflict,
  onKeep,
  onDiscard,
}: DraftNoticeProps) {
  const { t } = useTranslation("report");
  const fields = (["findings", "impression"] as const).filter(
    (field) => unsaved[field] !== undefined,
  );
  if (fields.length === 0) return null;

  if (!isFinal && !hasConflict) {
    return (
      <div
        data-testid="unsaved-notice"
        className="flex items-center gap-2 border-b border-border px-4 py-1 text-xs text-warning"
      >
        <PenLine className="h-3 w-3 shrink-0" />
        {t("draft.unsaved")}: {fields.map((field) => t(`${field}.title`)).join(", ")}
      </div>
    );
  }

  const shown = isFinal ? unsaved : saved;
  return (
    <div
      role="alert"
      className="max-h-64 space-y-2 overflow-y-auto border-b border-warning/30 bg-warning/10 px-4 py-3 text-xs"
    >
      <div className="flex items-start gap-2 font-medium text-warning">
        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
        {t(isFinal ? "draft.finalTitle" : "draft.conflictTitle")}
      </div>
      <p className="text-muted-foreground">
        {t(isFinal ? "draft.finalHint" : "draft.conflictHint")}
      </p>
      {fields.map((field) => (
        <div key={field}>
          <div className="font-medium text-foreground">{t(`${field}.title`)}</div>
          <p className="whitespace-pre-wrap text-foreground">{shown[field] || t("draft.empty")}</p>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        {!isFinal && (
          <Button variant="outline" size="sm" onClick={onKeep}>
            {t("draft.keepMine")}
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={onDiscard}>
          {t(isFinal ? "draft.discard" : "draft.takeSaved")}
        </Button>
      </div>
    </div>
  );
}
