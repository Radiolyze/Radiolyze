import { lazy, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { Columns2, Box, Loader2, View, Boxes } from "lucide-react";
import type { FindingBox, ImageRef, Series } from "@/types/radiology";
import type { FrameRequest } from "@/types/viewerSync";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DicomViewer, type ViewerProgress } from "./DicomViewer";
import { ViewerErrorBoundary } from "./ViewerErrorBoundary";

// MPR/VRT/Mesh pull in the Cornerstone volume-viewport stack and (for Mesh)
// vtk.js — several MB combined. Load them on demand only once the user picks
// one of these modes instead of shipping them in the initial route bundle.
const MPRViewer = lazy(() => import("./MPRViewer").then((m) => ({ default: m.MPRViewer })));
const VRTViewer = lazy(() => import("./VRTViewer").then((m) => ({ default: m.VRTViewer })));
const MeshViewer = lazy(() => import("./MeshViewer").then((m) => ({ default: m.MeshViewer })));

function ViewerLoadingFallback() {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
    </div>
  );
}

export type ViewerMode = "stack" | "mpr" | "vrt" | "mesh";

interface ComparisonSingleViewProps {
  currentSeries: Series | null;
  progress?: ViewerProgress;
  onFrameChange?: (frame: number, total: number) => void;
  onImageRefsChange?: (refs: ImageRef[]) => void;
  requestedFrame?: FrameRequest | null;
  priorStudiesCount: number;
  onEnableCompare: () => void;
  /** AI-detected bounding-box findings to overlay on the image */
  findings?: FindingBox[];
  /** Callback to analyze current frame (on-demand localization) */
  onAnalyzeFrame?: (imageRef: ImageRef) => Promise<void>;
  /** Whether frame analysis is in progress */
  isAnalyzingFrame?: boolean;
  /** StudyInstanceUID required by the segmentation backend */
  studyUid?: string | null;
}

export function ComparisonSingleView({
  currentSeries,
  progress,
  onFrameChange,
  onImageRefsChange,
  requestedFrame,
  priorStudiesCount,
  onEnableCompare,
  findings = [],
  onAnalyzeFrame,
  isAnalyzingFrame = false,
  studyUid,
}: ComparisonSingleViewProps) {
  const { t } = useTranslation("viewer");
  const [viewerMode, setViewerMode] = useState<ViewerMode>("stack");

  const showToggle = priorStudiesCount > 0 && currentSeries;

  // Check if series supports MPR/VRT (CT/MR/PT with sufficient frames)
  const supportsVolumeViewer =
    currentSeries &&
    ["CT", "MR", "PT"].includes(currentSeries.modality) &&
    (currentSeries.frameCount || 0) >= 10;

  return (
    <div className="h-full relative">
      {viewerMode === "stack" && (
        <ViewerErrorBoundary label="Stack">
          <DicomViewer
            series={currentSeries}
            progress={progress}
            onFrameChange={onFrameChange}
            onImageRefsChange={onImageRefsChange}
            requestedFrame={requestedFrame}
            findings={findings}
            onAnalyzeFrame={onAnalyzeFrame}
            isAnalyzingFrame={isAnalyzingFrame}
          />
        </ViewerErrorBoundary>
      )}
      {viewerMode === "mpr" && (
        <ViewerErrorBoundary label="MPR">
          <Suspense fallback={<ViewerLoadingFallback />}>
            <MPRViewer series={currentSeries} />
          </Suspense>
        </ViewerErrorBoundary>
      )}
      {viewerMode === "vrt" && (
        <ViewerErrorBoundary label="3D">
          <Suspense fallback={<ViewerLoadingFallback />}>
            <VRTViewer series={currentSeries} />
          </Suspense>
        </ViewerErrorBoundary>
      )}
      {viewerMode === "mesh" && (
        <ViewerErrorBoundary label={t("mesh.title")}>
          <Suspense fallback={<ViewerLoadingFallback />}>
            {/* Keyed: a model must not outlive the series it was made from. */}
            <MeshViewer
              key={currentSeries?.id}
              series={currentSeries}
              studyUid={studyUid ?? null}
            />
          </Suspense>
        </ViewerErrorBoundary>
      )}

      {/* Mode Toggle Buttons */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
        {/* MPR Toggle */}
        {supportsVolumeViewer && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={viewerMode === "mpr" ? "default" : "outline"}
                size="sm"
                onClick={() => setViewerMode(viewerMode === "mpr" ? "stack" : "mpr")}
                className="bg-card/90 backdrop-blur-xs"
              >
                <Box className="h-4 w-4 mr-2" />
                MPR
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {viewerMode === "mpr" ? t("mode.stack") : t("mpr.viewerTitle")}
            </TooltipContent>
          </Tooltip>
        )}

        {/* VRT 3D Toggle */}
        {supportsVolumeViewer && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={viewerMode === "vrt" ? "default" : "outline"}
                size="sm"
                onClick={() => setViewerMode(viewerMode === "vrt" ? "stack" : "vrt")}
                className="bg-card/90 backdrop-blur-xs"
              >
                <View className="h-4 w-4 mr-2" />
                3D
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {viewerMode === "vrt" ? t("mode.stack") : t("vrt.viewerTitle")}
            </TooltipContent>
          </Tooltip>
        )}

        {/* Mesh Model Toggle */}
        {supportsVolumeViewer && currentSeries?.modality === "CT" && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={viewerMode === "mesh" ? "default" : "outline"}
                size="sm"
                onClick={() => setViewerMode(viewerMode === "mesh" ? "stack" : "mesh")}
                className="bg-card/90 backdrop-blur-xs"
              >
                <Boxes className="h-4 w-4 mr-2" />
                {t("mesh.title")}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t("mesh.tooltip")}</TooltipContent>
          </Tooltip>
        )}

        {/* Compare Mode Toggle */}
        {showToggle && viewerMode === "stack" && (
          <Button
            variant="outline"
            size="sm"
            onClick={onEnableCompare}
            className="bg-card/90 backdrop-blur-xs"
          >
            <Columns2 className="h-4 w-4 mr-2" />
            {t("comparison.enable")}
            <Badge variant="secondary" className="ml-2">
              {priorStudiesCount}
            </Badge>
          </Button>
        )}
      </div>
    </div>
  );
}
