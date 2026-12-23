import { useTranslation } from "react-i18next";
import { FileText, Clock, CheckCircle, Sparkles } from "lucide-react";
import type { AIStatus, QueueItem, ReportStatus } from "@/types/radiology";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useDateFormat } from "@/hooks/useDateFormat";

export interface OlderStudiesProps {
  /** Studies that exist but are not in the list. */
  remainingCount?: number;
  onLoadMore?: () => void;
  isLoadingMore?: boolean;
}

interface ReportQueueProps extends OlderStudiesProps {
  items: QueueItem[];
  selectedItemId: string | null;
  onSelectItem: (item: QueueItem) => void;
}

export function ReportQueue({
  items,
  selectedItemId,
  onSelectItem,
  remainingCount = 0,
  onLoadMore,
  isLoadingMore = false,
}: ReportQueueProps) {
  const { t } = useTranslation("common");
  const { t: tReport } = useTranslation("report");
  const { formatTime } = useDateFormat();

  const pendingCount = items.filter(
    (i) => i.report.status === "pending" || i.report.status === "in_progress",
  ).length;

  const statusConfig: Record<
    ReportStatus,
    { icon: typeof Clock; label: string; className: string }
  > = {
    pending: {
      icon: Clock,
      label: t("status.pending"),
      className: "bg-muted text-muted-foreground",
    },
    in_progress: {
      icon: FileText,
      label: t("status.inProgress"),
      className: "bg-info/20 text-info",
    },
    draft: {
      icon: FileText,
      label: t("status.draft"),
      className: "bg-warning/20 text-warning",
    },
    approved: {
      icon: CheckCircle,
      label: t("status.approved"),
      className: "bg-success/20 text-success",
    },
    finalized: {
      icon: CheckCircle,
      label: t("status.finalized"),
      className: "bg-success/20 text-success",
    },
  };

  const priorityConfig = {
    normal: null,
    urgent: {
      label: t("priority.urgent"),
      className: "bg-warning/20 text-warning border-warning/30",
    },
    stat: {
      label: t("priority.stat"),
      className: "bg-destructive/20 text-destructive border-destructive/30",
    },
  };

  const aiStatusConfig: Record<AIStatus, { label: string; className: string }> = {
    idle: { label: tReport("ai.status.idle"), className: "bg-muted text-muted-foreground" },
    queued: {
      label: tReport("ai.status.queued"),
      className: "bg-warning/20 text-warning border-warning/30",
    },
    processing: {
      label: tReport("ai.status.running"),
      className: "bg-info/20 text-info border-info/30",
    },
    error: {
      label: tReport("ai.status.failed"),
      className: "bg-destructive/20 text-destructive border-destructive/30",
    },
  };

  return (
    <div className="flex flex-col border-t border-sidebar-border">
      <div className="px-4 py-3 border-b border-sidebar-border flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium text-sidebar-foreground">
          <FileText className="h-4 w-4" />
          <span>{t("queue.title")}</span>
        </div>
        {pendingCount > 0 && (
          <Badge variant="secondary" className="bg-primary/20 text-primary">
            {pendingCount}
          </Badge>
        )}
      </div>

      <div className="overflow-y-auto max-h-48 p-2 space-y-1">
        {items.map((item) => {
          // The status now also arrives over the WebSocket, so an unknown value
          // must render as pending rather than crash the whole queue.
          const status = statusConfig[item.report.status] ?? statusConfig.pending;
          const priority = priorityConfig[item.priority];
          const StatusIcon = status.icon;
          const aiStatus = item.report.aiStatus;
          const aiConfig = aiStatus ? aiStatusConfig[aiStatus] : null;

          return (
            <button
              key={item.id}
              onClick={() => onSelectItem(item)}
              className={cn(
                "w-full p-2 rounded-lg text-left transition-colors",
                "hover:bg-sidebar-accent",
                "focus:outline-hidden focus:ring-2 focus:ring-sidebar-ring",
                selectedItemId === item.id
                  ? "bg-sidebar-accent border border-primary/50"
                  : "bg-transparent",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-sidebar-foreground truncate">
                    {item.patient.name}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {item.study.studyDescription}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <Badge
                    variant="outline"
                    className={cn("text-[10px] px-1.5 py-0", status.className)}
                  >
                    <StatusIcon className="h-3 w-3 mr-1" />
                    {status.label}
                  </Badge>
                  {aiStatus && aiStatus !== "idle" && aiConfig && (
                    <Badge
                      variant="outline"
                      className={cn("text-[10px] px-1.5 py-0", aiConfig.className)}
                    >
                      <Sparkles className="h-3 w-3 mr-1" />
                      {aiConfig.label}
                    </Badge>
                  )}
                  {priority && (
                    <Badge
                      variant="outline"
                      className={cn("text-[10px] px-1.5 py-0", priority.className)}
                    >
                      {priority.label}
                    </Badge>
                  )}
                </div>
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">
                {formatTime(item.report.createdAt)}
              </p>
            </button>
          );
        })}
      </div>

      {remainingCount > 0 && (
        <div className="px-4 py-1 border-t border-sidebar-border flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {t("queue.shown", { shown: items.length, total: items.length + remainingCount })}
          </span>
          <Button variant="ghost" size="sm" onClick={onLoadMore} disabled={isLoadingMore}>
            {t(isLoadingMore ? "queue.loadingMore" : "queue.loadMore")}
          </Button>
        </div>
      )}
    </div>
  );
}
