import { useTranslation } from "react-i18next";
import { CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SignerNameField } from "@/components/Forms/SignerNameField";
import type { ReportTexts } from "@/hooks/reporting/useReportStore";
import { useSigner } from "@/hooks/useSigner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

interface ApprovalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (signature: string) => void;
  /** Whose report this is, e.g. name, number and study. */
  subject?: string;
  /** The text that will be signed. */
  texts: ReportTexts;
  hasUnsavedChanges?: boolean;
  disabled?: boolean;
  triggerLabel?: string;
  title?: string;
  description?: string;
}

/**
 * The last look before signing.
 *
 * Whoever is logged in signs. A name is only asked for without a login, where
 * the backend has no session to take it from.
 */
export function ApprovalDialog({
  open,
  onOpenChange,
  onConfirm,
  subject,
  texts,
  hasUnsavedChanges = false,
  disabled = false,
  triggerLabel,
  title,
  description,
}: ApprovalDialogProps) {
  const { t } = useTranslation("report");
  const { signer, isLoggedIn, name, setName } = useSigner();

  const handleConfirm = () => {
    if (disabled || !signer) return;
    onConfirm(signer);
    setName("");
    onOpenChange(false);
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogTrigger asChild>
        <Button className="w-full" size="lg" disabled={disabled}>
          <CheckCircle className="h-5 w-5 mr-2" />
          {triggerLabel || t("approval.approve")}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title || t("approval.title")}</AlertDialogTitle>
          <AlertDialogDescription>
            {description || t("approval.description")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {subject && <p className="text-sm font-semibold text-foreground">{subject}</p>}
        <div className="max-h-64 space-y-3 overflow-y-auto rounded-md border border-border p-3 text-sm">
          {(["findings", "impression"] as const).map((field) => (
            <div key={field}>
              <div className="font-medium text-muted-foreground">{t(`${field}.title`)}</div>
              <p className="whitespace-pre-wrap text-foreground">{texts[field]}</p>
            </div>
          ))}
        </div>
        {isLoggedIn ? (
          <p className="text-sm font-medium text-foreground">
            {t("approval.signingAs", { name: signer })}
          </p>
        ) : (
          <SignerNameField id="report-signature" value={name} onChange={setName} />
        )}
        <p className="text-sm text-muted-foreground">
          {t("approval.finalNotice")}
          {hasUnsavedChanges && ` ${t("approval.unsavedIncluded")}`}
        </p>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("approval.cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={handleConfirm} disabled={disabled || !signer}>
            {t("approval.approve")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
