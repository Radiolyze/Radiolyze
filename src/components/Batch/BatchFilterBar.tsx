import { useTranslation } from "react-i18next";
import { Download, Search, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { Progress } from "@/components/ui/progress";
import { SignerNameField } from "@/components/Forms/SignerNameField";
import type { BatchReport } from "@/hooks/useBatchReports";
import { useSigner } from "@/hooks/useSigner";
import type { ReportStatus } from "@/types/radiology";

interface BatchFilterBarProps {
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
  modalityFilter: string;
  onModalityFilterChange: (value: string) => void;
  modalities: string[];
  selectedCount: number;
  approvable: BatchReport[];
  /** Selected reports that could be signed if the user had opened them. */
  unopenedCount: number;
  isProcessing: boolean;
  processProgress: number;
  onBulkApprove: (signature: string) => void;
  onBulkExport: () => void;
  onBulkDelete: () => void;
}

const ALL_STATUSES: ReportStatus[] = ["pending", "in_progress", "draft", "approved", "finalized"];

export function BatchFilterBar({
  searchQuery,
  onSearchQueryChange,
  statusFilter,
  onStatusFilterChange,
  modalityFilter,
  onModalityFilterChange,
  modalities,
  selectedCount,
  approvable,
  unopenedCount,
  isProcessing,
  processProgress,
  onBulkApprove,
  onBulkExport,
  onBulkDelete,
}: BatchFilterBarProps) {
  const { t } = useTranslation("batch");
  const { t: tCommon } = useTranslation("common");
  const { t: tReport } = useTranslation("report");
  const { signer, isLoggedIn, name, setName } = useSigner();

  return (
    <Card>
      <CardContent className="py-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex-1 min-w-[200px]">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder={t("filters.searchPlaceholder")}
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>

          <Select value={statusFilter} onValueChange={onStatusFilterChange}>
            <SelectTrigger className="w-[150px]">
              <SelectValue placeholder={t("filters.status")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("filters.allStatuses")}</SelectItem>
              {ALL_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {tCommon(`status.${status === "in_progress" ? "inProgress" : status}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={modalityFilter} onValueChange={onModalityFilterChange}>
            <SelectTrigger className="w-[120px]">
              <SelectValue placeholder={t("filters.modality")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("filters.allModalities")}</SelectItem>
              {modalities.map((mod) => (
                <SelectItem key={mod} value={mod}>
                  {mod}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {selectedCount > 0 && (
            <div className="flex items-center gap-2 ml-auto">
              <Badge variant="secondary">{t("actions.selected", { count: selectedCount })}</Badge>

              {unopenedCount > 0 && (
                <span className="text-xs text-warning">
                  {t("bulk.notOpened", { count: unopenedCount })}
                </span>
              )}

              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="default" size="sm" disabled={approvable.length === 0}>
                    <Send className="h-4 w-4 mr-1" />
                    {tCommon("actions.approve")} ({approvable.length})
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      {t("bulk.confirmApprove", { count: approvable.length })}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      {t("bulk.onlyOpened")}
                      {unopenedCount > 0 && ` ${t("bulk.leftOut", { count: unopenedCount })}`}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <ul className="max-h-64 space-y-1 overflow-y-auto rounded-md border border-border p-3 text-sm">
                    {approvable.map((report) => (
                      <li key={report.id}>
                        {[report.patientName, report.mrn, report.studyDescription].join(" · ")}
                      </li>
                    ))}
                  </ul>
                  {isLoggedIn ? (
                    <p className="text-sm font-medium text-foreground">
                      {tReport("approval.signingAs", { name: signer })}
                    </p>
                  ) : (
                    <SignerNameField id="bulk-signature" value={name} onChange={setName} />
                  )}
                  <AlertDialogFooter>
                    <AlertDialogCancel>{tCommon("actions.cancel")}</AlertDialogCancel>
                    <AlertDialogAction disabled={!signer} onClick={() => onBulkApprove(signer)}>
                      {tCommon("actions.approve")}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>

              <Button variant="outline" size="sm" onClick={onBulkExport}>
                <Download className="h-4 w-4 mr-1" />
                {tCommon("actions.export")}
              </Button>

              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline" size="sm" className="text-destructive">
                    <Trash2 className="h-4 w-4 mr-1" />
                    {tCommon("actions.delete")}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{tCommon("actions.delete")}?</AlertDialogTitle>
                    <AlertDialogDescription>
                      {t("bulk.deleteConfirm", { count: selectedCount })}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{tCommon("actions.cancel")}</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={onBulkDelete}
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                      {tCommon("actions.delete")}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          )}
        </div>

        {isProcessing && (
          <div className="mt-4">
            <div className="flex items-center justify-between text-sm mb-2">
              <span className="text-muted-foreground">
                {t("bulk.processing", { current: Math.round(processProgress), total: 100 })}
              </span>
              <span className="font-mono">{Math.round(processProgress)}%</span>
            </div>
            <Progress value={processProgress} className="h-2" />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
