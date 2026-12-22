import type { FindingBox, ImageRef, Series } from "@/types/radiology";
import type { ViewerProgress } from "./DicomViewer";
import type { FrameChangeHandler, FrameRequest, ViewportState } from "@/types/viewerSync";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { DicomViewer } from "./DicomViewer";
import { ViewerEmptyState } from "./ViewerEmptyState";
import { ViewerErrorBoundary } from "./ViewerErrorBoundary";

type BadgeVariant = "primary" | "secondary";

interface ComparisonPaneProps {
  series: Series | null;
  label?: string;
  date?: string;
  badgeVariant: BadgeVariant;
  progress?: ViewerProgress;
  onFrameChange?: FrameChangeHandler;
  onViewportChange?: (state: Partial<ViewportState>) => void;
  syncState?: Partial<ViewportState>;
  onImageRefsChange?: (refs: ImageRef[]) => void;
  requestedFrame?: FrameRequest | null;
  linkedFrame?: FrameRequest | null;
  scrollsWithKeys?: boolean;
  emptyMessage: string;
  className?: string;
  /** AI-detected bounding-box findings to overlay on the image */
  findings?: FindingBox[];
  /** Callback to analyze current frame (on-demand localization) */
  onAnalyzeFrame?: (imageRef: ImageRef) => Promise<void>;
  /** Whether frame analysis is in progress */
  isAnalyzingFrame?: boolean;
}

const badgeClassNameByVariant: Record<BadgeVariant, string> = {
  primary: "bg-primary text-primary-foreground",
  secondary: "bg-secondary text-secondary-foreground",
};

export function ComparisonPane({
  series,
  label,
  date,
  badgeVariant,
  progress,
  onFrameChange,
  onViewportChange,
  syncState,
  onImageRefsChange,
  requestedFrame,
  linkedFrame,
  scrollsWithKeys,
  emptyMessage,
  className,
  findings = [],
  onAnalyzeFrame,
  isAnalyzingFrame = false,
}: ComparisonPaneProps) {
  return (
    <div className={cn("flex-1 relative", className)}>
      <div className="absolute top-2 left-2 z-20 flex items-center gap-2">
        <Badge className={badgeClassNameByVariant[badgeVariant]}>
          {label}
          {date && <span className="ml-1 opacity-70">{date}</span>}
        </Badge>
      </div>
      {series ? (
        <ViewerErrorBoundary label={label}>
          <DicomViewer
            series={series}
            progress={progress}
            onFrameChange={onFrameChange}
            onViewportChange={onViewportChange}
            syncState={syncState}
            onImageRefsChange={onImageRefsChange}
            requestedFrame={requestedFrame}
            linkedFrame={linkedFrame}
            scrollsWithKeys={scrollsWithKeys}
            findings={findings}
            onAnalyzeFrame={onAnalyzeFrame}
            isAnalyzingFrame={isAnalyzingFrame}
          />
        </ViewerErrorBoundary>
      ) : (
        <ViewerEmptyState title={emptyMessage} />
      )}
    </div>
  );
}
