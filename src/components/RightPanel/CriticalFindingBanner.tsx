import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Check } from "lucide-react";
import { SignerNameField } from "@/components/Forms/SignerNameField";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { isOpenAlert } from "@/hooks/reporting/useCriticalFindings";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useSigner } from "@/hooks/useSigner";
import type { CriticalAlert } from "@/services/reportClient";

interface CriticalFindingBannerProps {
  alerts: CriticalAlert[];
  /** The text could not be checked. */
  isUnchecked?: boolean;
  onRecheck: () => void;
  onAcknowledge: (alertId: string, name?: string) => void;
}

/** Critical findings in the saved report. The open ones block signing. */
export function CriticalFindingBanner({
  alerts,
  isUnchecked = false,
  onRecheck,
  onAcknowledge,
}: CriticalFindingBannerProps) {
  const { t } = useTranslation("report");
  const { formatDateTime } = useDateFormat();
  const { signer, isLoggedIn, name, setName } = useSigner();
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const open = alerts.filter(isOpenAlert);
  const acknowledged = alerts.filter((alert) => !isOpenAlert(alert));
  // Gone as soon as the alert is, so it is never confirmed for another report.
  const confirming = open.find((alert) => alert.id === confirmingId);

  const confirm = () => {
    if (!confirming || !signer) return;
    onAcknowledge(confirming.id, isLoggedIn ? undefined : signer);
    setConfirmingId(null);
    setName("");
  };

  return (
    <>
      {isUnchecked && (
        <div
          role="alert"
          className="flex items-center gap-2 border-b border-warning/30 bg-warning/10 px-4 py-2 text-xs text-warning"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span className="flex-1">{t("criticalFinding.unchecked")}</span>
          <Button size="sm" variant="outline" onClick={onRecheck}>
            {t("criticalFinding.recheck")}
          </Button>
        </div>
      )}

      {open.length > 0 && (
        <div
          role="alert"
          data-testid="critical-findings"
          className="border-b-2 border-destructive bg-destructive/10 px-4 py-3"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-destructive">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            {t("criticalFinding.title", { count: open.length })}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{t("criticalFinding.blocksSigning")}</p>
          <ul className="mt-2 space-y-2">
            {open.map((alert) => (
              <li key={alert.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="font-medium">{alert.finding_type}</span>
                <Button
                  size="sm"
                  variant="destructive"
                  aria-label={`${t("criticalFinding.acknowledge")}: ${alert.finding_type}`}
                  onClick={() => setConfirmingId(alert.id)}
                >
                  {t("criticalFinding.acknowledge")}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {acknowledged.length > 0 && (
        <ul className="space-y-1 border-b border-border px-4 py-2 text-xs text-muted-foreground">
          {acknowledged.map((alert) => (
            <li key={alert.id} className="flex items-start gap-2">
              <Check className="mt-0.5 h-3 w-3 shrink-0" />
              {t("criticalFinding.acknowledgedBy", {
                finding: alert.finding_type,
                name: alert.acknowledged_by,
                date: formatDateTime(alert.acknowledged_at!),
              })}
            </li>
          ))}
        </ul>
      )}

      <AlertDialog
        open={Boolean(confirming)}
        onOpenChange={(isOpen) => !isOpen && setConfirmingId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("criticalFinding.ackTitle", { finding: confirming?.finding_type })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t("criticalFinding.ackDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          {isLoggedIn ? (
            <p className="text-sm">{t("criticalFinding.ackAs", { name: signer })}</p>
          ) : (
            <SignerNameField id="critical-finding-name" value={name} onChange={setName} />
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>{t("criticalFinding.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={confirm} disabled={!signer}>
              {t("criticalFinding.confirmAck")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
