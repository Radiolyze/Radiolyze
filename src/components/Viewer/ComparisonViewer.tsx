import { useState, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { FrameChangeHandler, SyncOptions, ViewportState } from "@/types/viewerSync";
import type { FindingBox, ImageRef, Series, Study } from "@/types/radiology";
import { useLinkedFrames } from "@/hooks/useLinkedFrames";
import { useViewportSync } from "@/hooks/useViewportSync";
import type { ViewerProgress } from "./DicomViewer";
import type { PriorStudy } from "./comparisonTypes";
import { ComparisonToolbar } from "./ComparisonToolbar";
import { ComparisonPane } from "./ComparisonPane";
import { ComparisonSyncIndicator } from "./ComparisonSyncIndicator";
import { ComparisonSingleView } from "./ComparisonSingleView";

interface ComparisonViewerProps {
  currentSeries: Series | null;
  currentStudy?: Study;
  priorStudies?: PriorStudy[];
  progress?: ViewerProgress;
  onFrameChange?: (frame: number, total: number) => void;
  onImageRefsChange?: (refs: ImageRef[]) => void;
  onPriorImageRefsChange?: (refs: ImageRef[]) => void;
  evidenceSelection?: { seriesId: string; stackIndex: number } | null;
  /** AI bounding boxes; each is only drawn on the image it was made for */
  findings?: FindingBox[];
  /** Callback to analyze current frame (on-demand localization) */
  onAnalyzeFrame?: (imageRef: ImageRef) => Promise<void>;
  /** Whether frame analysis is in progress */
  isAnalyzingFrame?: boolean;
}

export function ComparisonViewer({
  currentSeries,
  currentStudy,
  priorStudies = [],
  progress,
  onFrameChange,
  onImageRefsChange,
  onPriorImageRefsChange,
  evidenceSelection,
  findings = [],
  onAnalyzeFrame,
  isAnalyzingFrame = false,
}: ComparisonViewerProps) {
  const { t } = useTranslation("viewer");
  const [isCompareMode, setIsCompareMode] = useState(false);
  const [isSwapped, setIsSwapped] = useState(false);
  const [selectedPriorStudyId, setSelectedPriorStudyId] = useState<string | null>(null);
  const [selectedPriorSeriesId, setSelectedPriorSeriesId] = useState<string | null>(null);
  const [syncOptions, setSyncOptions] = useState<SyncOptions>({
    frames: true,
    zoom: false,
    pan: false,
    windowLevel: false,
  });

  // Viewport sync state - what gets passed to the "other" viewer
  const [currentViewerSyncState, setCurrentViewerSyncState] = useState<Partial<ViewportState>>({});
  const [priorViewerSyncState, setPriorViewerSyncState] = useState<Partial<ViewportState>>({});

  const syncViewportChange = useViewportSync(syncOptions);

  // Get selected prior study and series
  const selectedPriorStudy = priorStudies.find((p) => p.study.id === selectedPriorStudyId);
  const selectedPriorSeries = selectedPriorStudy?.study.series.find(
    (s) => s.id === selectedPriorSeriesId,
  );

  const hasSyncEnabled = syncOptions.zoom || syncOptions.pan || syncOptions.windowLevel;

  const linkedFrames = useLinkedFrames({
    currentSeriesId: currentSeries?.id,
    priorSeriesId: selectedPriorSeries?.id,
    isLinked: syncOptions.frames,
  });
  const { alignPrior, onCurrentFrameChange, reset: resetLinkedFrames } = linkedFrames;

  // Toggle individual sync options
  const toggleSyncOption = useCallback(
    (option: keyof SyncOptions) => {
      if (option === "frames" && !syncOptions.frames) alignPrior();
      setSyncOptions((prev) => ({ ...prev, [option]: !prev[option] }));
    },
    [alignPrior, syncOptions.frames],
  );

  const handleCurrentFrameChange = useCallback<FrameChangeHandler>(
    (frame, total, isFollowing) => {
      onCurrentFrameChange(frame, total, isFollowing);
      onFrameChange?.(frame, total);
    },
    [onCurrentFrameChange, onFrameChange],
  );

  // Handle viewport state changes from current viewer and sync to prior
  const handleCurrentViewportChange = useCallback(
    (state: Partial<ViewportState>) => {
      syncViewportChange(state, setPriorViewerSyncState);
    },
    [syncViewportChange],
  );

  // Handle viewport state changes from prior viewer and sync to current
  const handlePriorViewportChange = useCallback(
    (state: Partial<ViewportState>) => {
      syncViewportChange(state, setCurrentViewerSyncState);
    },
    [syncViewportChange],
  );

  const handleEnableCompare = useCallback(() => {
    setIsCompareMode(true);
    setIsSwapped(false);
    resetLinkedFrames();
    // Reset sync states
    setCurrentViewerSyncState({});
    setPriorViewerSyncState({});
    // Auto-select first prior study and series if available
    if (priorStudies.length > 0 && !selectedPriorStudyId) {
      const firstPrior = priorStudies[0];
      setSelectedPriorStudyId(firstPrior.study.id);
      if (firstPrior.study.series.length > 0) {
        setSelectedPriorSeriesId(firstPrior.study.series[0].id);
      }
    }
  }, [priorStudies, resetLinkedFrames, selectedPriorStudyId]);

  const handleDisableCompare = useCallback(() => {
    setIsCompareMode(false);
    setIsSwapped(false);
    setCurrentViewerSyncState({});
    setPriorViewerSyncState({});
  }, []);

  const handleSwapViews = useCallback(() => {
    resetLinkedFrames();
    setIsSwapped((prev) => !prev);
  }, [resetLinkedFrames]);

  const handleSelectPriorStudy = useCallback(
    (studyId: string) => {
      setSelectedPriorStudyId(studyId);
      const study = priorStudies.find((p) => p.study.id === studyId);
      if (study && study.study.series.length > 0) {
        // Try to find matching series by description
        const currentDesc = currentSeries?.seriesDescription?.toLowerCase() || "";
        const matchingSeries = study.study.series.find(
          (s) =>
            s.seriesDescription?.toLowerCase().includes(currentDesc) ||
            currentDesc.includes(s.seriesDescription?.toLowerCase() || ""),
        );
        setSelectedPriorSeriesId(matchingSeries?.id || study.study.series[0].id);
      }
    },
    [priorStudies, currentSeries],
  );

  // Keeps its identity until another image is selected: every object is a new jump.
  const evidenceFrame = useMemo(
    () => evidenceSelection && { index: evidenceSelection.stackIndex },
    [evidenceSelection],
  );

  // Determine which series goes where based on swap state
  const leftSeries = isSwapped ? selectedPriorSeries : currentSeries;
  const rightSeries = isSwapped ? currentSeries : selectedPriorSeries;
  const leftLabel = isSwapped ? selectedPriorStudy?.label : t("comparison.current");
  const rightLabel = isSwapped ? t("comparison.current") : selectedPriorStudy?.label;
  const leftDate = isSwapped ? selectedPriorStudy?.date : undefined;
  const rightDate = isSwapped ? undefined : selectedPriorStudy?.date;
  const leftProgress = isSwapped ? undefined : progress;
  const rightProgress = isSwapped ? progress : undefined;
  const leftFrameHandler = isSwapped ? linkedFrames.onPriorFrameChange : handleCurrentFrameChange;
  const rightFrameHandler = isSwapped ? handleCurrentFrameChange : linkedFrames.onPriorFrameChange;
  const leftLinkedFrame = isSwapped ? linkedFrames.priorRequest : linkedFrames.currentRequest;
  const rightLinkedFrame = isSwapped ? linkedFrames.currentRequest : linkedFrames.priorRequest;
  const leftViewportHandler = isSwapped ? handlePriorViewportChange : handleCurrentViewportChange;
  const rightViewportHandler = isSwapped ? handleCurrentViewportChange : handlePriorViewportChange;
  const leftSyncState = isSwapped ? priorViewerSyncState : currentViewerSyncState;
  const rightSyncState = isSwapped ? currentViewerSyncState : priorViewerSyncState;
  const evidenceFor = (series?: Series | null) =>
    evidenceSelection && series?.id === evidenceSelection.seriesId ? evidenceFrame : null;
  const leftImageRefsChange = !isSwapped ? onImageRefsChange : undefined;
  const rightImageRefsChange = isSwapped ? onImageRefsChange : undefined;
  const leftPriorImageRefsChange = isSwapped ? onPriorImageRefsChange : undefined;
  const rightPriorImageRefsChange = !isSwapped ? onPriorImageRefsChange : undefined;
  const leftBadgeVariant = isSwapped ? "secondary" : "primary";
  const rightBadgeVariant = isSwapped ? "primary" : "secondary";
  const showSyncIndicator = Boolean(selectedPriorSeries) && (syncOptions.frames || hasSyncEnabled);

  // Single viewer mode
  if (!isCompareMode) {
    return (
      <ComparisonSingleView
        currentSeries={currentSeries}
        progress={progress}
        onFrameChange={onFrameChange}
        onImageRefsChange={onImageRefsChange}
        requestedFrame={evidenceFor(currentSeries)}
        priorStudiesCount={priorStudies.length}
        onEnableCompare={handleEnableCompare}
        findings={findings}
        onAnalyzeFrame={onAnalyzeFrame}
        isAnalyzingFrame={isAnalyzingFrame}
        studyUid={currentStudy?.id ?? null}
      />
    );
  }

  // Split view comparison mode
  return (
    <div className="h-full flex flex-col">
      {/* Comparison Toolbar */}
      <ComparisonToolbar
        priorStudies={priorStudies}
        selectedPriorStudyId={selectedPriorStudyId}
        selectedPriorSeriesId={selectedPriorSeriesId}
        selectedPriorStudy={selectedPriorStudy}
        syncOptions={syncOptions}
        hasSyncEnabled={hasSyncEnabled}
        isSwapped={isSwapped}
        onSelectPriorStudy={handleSelectPriorStudy}
        onSelectPriorSeries={setSelectedPriorSeriesId}
        onToggleSyncOption={toggleSyncOption}
        onSwap={handleSwapViews}
        onDisable={handleDisableCompare}
      />

      {/* Split View */}
      <div className="flex-1 flex relative">
        {/* Left Panel */}
        <ComparisonPane
          className="border-r border-border"
          series={leftSeries || null}
          label={leftLabel || t("comparison.prior")}
          date={leftDate}
          badgeVariant={leftBadgeVariant}
          progress={leftProgress}
          onFrameChange={leftFrameHandler}
          onViewportChange={leftViewportHandler}
          syncState={leftSyncState}
          onImageRefsChange={leftImageRefsChange ?? leftPriorImageRefsChange}
          requestedFrame={evidenceFor(leftSeries)}
          linkedFrame={leftLinkedFrame}
          scrollsWithKeys={!isSwapped || !syncOptions.frames}
          emptyMessage={t("comparison.noStudySelected")}
          findings={findings}
          onAnalyzeFrame={!isSwapped ? onAnalyzeFrame : undefined}
          isAnalyzingFrame={isAnalyzingFrame}
        />

        {/* Right Panel */}
        <ComparisonPane
          series={rightSeries || null}
          label={rightLabel || t("comparison.prior")}
          date={rightDate}
          badgeVariant={rightBadgeVariant}
          progress={rightProgress}
          onFrameChange={rightFrameHandler}
          onViewportChange={rightViewportHandler}
          syncState={rightSyncState}
          onImageRefsChange={rightImageRefsChange ?? rightPriorImageRefsChange}
          requestedFrame={evidenceFor(rightSeries)}
          linkedFrame={rightLinkedFrame}
          scrollsWithKeys={isSwapped || !syncOptions.frames}
          emptyMessage={t("comparison.noStudySelected")}
          findings={findings}
          onAnalyzeFrame={isSwapped ? onAnalyzeFrame : undefined}
          isAnalyzingFrame={isAnalyzingFrame}
        />

        <ComparisonSyncIndicator isVisible={showSyncIndicator} syncOptions={syncOptions} />
      </div>
    </div>
  );
}
