import { useState, useEffect, useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { AIStatus, FindingBox, ImageRef, QAStatus, Series } from "@/types/radiology";
import type { AnnotationToolId, AllToolId } from "@/types/viewer";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useUserPreferences } from "@/hooks/useUserPreferences";
import { useDicomSeriesInstances } from "@/hooks/useDicomSeriesInstances";
import { useCornerstoneStackViewport } from "@/hooks/useCornerstoneStackViewport";
import { useApplyViewportSyncState } from "@/hooks/useApplyViewportSyncState";
import { useStackPrefetch } from "@/hooks/useStackPrefetch";
import { useCornerstoneViewerTools } from "@/hooks/useCornerstoneViewerTools";
import { useStackFrameNavigation } from "@/hooks/useStackFrameNavigation";
import { useCornerstoneStackSetup } from "@/hooks/useCornerstoneStackSetup";
import { useImagePlacement } from "@/hooks/useImagePlacement";
import { useViewerReset } from "@/hooks/useViewerReset";
import { useAnnotationMode } from "@/hooks/useAnnotationMode";
import { ProgressOverlay } from "./ProgressOverlay";
import { DicomViewerToolbar } from "./DicomViewerToolbar";
import { DicomViewerStateOverlay } from "./DicomViewerStateOverlay";
import { DicomViewerFrameOverlays } from "./DicomViewerFrameOverlays";
import { ViewerEmptyState } from "./ViewerEmptyState";
import { AnnotationPanel } from "./AnnotationPanel";
import { AnnotationLabelDialog } from "./AnnotationLabelDialog";
import { AIFindingsOverlay } from "./AIFindingsOverlay";
import { exportAnnotations } from "@/services/annotations";
import type { FrameChangeHandler, FrameRequest, ViewportState } from "@/types/viewerSync";
import type { AnnotationCategory, TrainingAnnotation } from "@/types/annotations";
import { viewerTools, annotationTools, windowLevelPresets } from "@/config/viewer";
import type { ViewerToolId } from "@/types/viewer";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { isSameImage } from "@/lib/imageRefs";
import { logger } from "@/lib/logger";

interface DicomViewerProps {
  series: Series | null;
  onFrameChange?: FrameChangeHandler;
  progress?: ViewerProgress;
  /** Callback when viewport state changes (zoom, pan, window/level) */
  onViewportChange?: (state: Partial<ViewportState>) => void;
  /** External viewport state to sync from another viewer */
  syncState?: Partial<ViewportState>;
  /** Whether the arrow keys scroll; off if this viewer follows another one */
  scrollsWithKeys?: boolean;
  onImageRefsChange?: (refs: ImageRef[]) => void;
  /** An image the user asked for elsewhere */
  requestedFrame?: FrameRequest | null;
  /** The image that goes with the one in the linked viewer */
  linkedFrame?: FrameRequest | null;
  /** Show annotation panel */
  showAnnotationPanel?: boolean;
  /** AI bounding boxes; each is only drawn on the image it was made for */
  findings?: FindingBox[];
  /** Callback to analyze current frame (on-demand localization) */
  onAnalyzeFrame?: (imageRef: ImageRef) => Promise<void>;
  /** Whether frame analysis is in progress */
  isAnalyzingFrame?: boolean;
}

type Tool = ViewerToolId;

type ASRStatus = "idle" | "listening" | "processing";

export interface ViewerProgress {
  asrStatus: ASRStatus;
  asrConfidence?: number;
  aiStatus: AIStatus;
  qaStatus: QAStatus;
}

export function DicomViewer({
  series,
  onFrameChange,
  progress,
  onViewportChange,
  syncState,
  onImageRefsChange,
  requestedFrame,
  linkedFrame,
  scrollsWithKeys = true,
  showAnnotationPanel = true,
  findings = [],
  onAnalyzeFrame,
  isAnalyzingFrame = false,
}: DicomViewerProps) {
  const { t } = useTranslation("viewer");
  const { preferences, setPreference } = useUserPreferences();
  const [currentFrame, setCurrentFrame] = useState(0);
  const [activeTool, setActiveTool] = useState<AllToolId>(preferences.defaultTool as Tool);
  const [zoom, setZoom] = useState(1);
  const [selectedPresetId, setSelectedPresetId] = useState(windowLevelPresets[0].id);
  const [viewerError, setViewerError] = useState<string | null>(null);
  const [showFindingsOverlay, setShowFindingsOverlay] = useState(true);

  const {
    imageIds,
    imageRefs,
    isLoading: isFetchingInstances,
    error: loadError,
  } = useDicomSeriesInstances(series);

  const activeToolRef = useRef<AllToolId>(activeTool);

  // Persist window/level per modality so it is restored across sessions.
  const modality = series?.modality;
  const preferencesRef = useRef(preferences);
  useEffect(() => {
    preferencesRef.current = preferences;
  }, [preferences]);
  const wlPersistTimeoutRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (wlPersistTimeoutRef.current) {
        window.clearTimeout(wlPersistTimeoutRef.current);
      }
    },
    [],
  );

  const handleViewportChange = useCallback(
    (state: Partial<ViewportState>) => {
      onViewportChange?.(state);
      if (state.windowLevel && modality) {
        const { width, center } = state.windowLevel;
        // Skip persistence when the value is unchanged. Programmatic voiRange
        // updates also emit VOI_MODIFIED, so this guard prevents a re-apply loop.
        const existing = preferencesRef.current.viewportWL[modality];
        if (existing && existing.windowWidth === width && existing.windowCenter === center) {
          return;
        }
        if (wlPersistTimeoutRef.current) {
          window.clearTimeout(wlPersistTimeoutRef.current);
        }
        wlPersistTimeoutRef.current = window.setTimeout(() => {
          setPreference("viewportWL", {
            ...preferencesRef.current.viewportWL,
            [modality]: { windowWidth: width, windowCenter: center },
          });
        }, 500);
      }
    },
    [modality, onViewportChange, setPreference],
  );

  const viewerInstanceIdRef = useRef<string | null>(null);
  if (viewerInstanceIdRef.current === null) {
    viewerInstanceIdRef.current = `dicom-viewer-${Math.random().toString(36).slice(2, 9)}`;
  }
  const viewerInstanceId = viewerInstanceIdRef.current;
  const renderingEngineId = `${viewerInstanceId}-engine`;
  const viewportId = `${viewerInstanceId}-viewport`;
  const toolGroupId = `${viewerInstanceId}-tools`;

  const {
    viewportRef,
    stackViewportRef,
    toolGroupRef,
    initialParallelScaleRef,
    syncingRef,
    isInitializing: isInitializingCornerstone,
    isReady: isViewportReady,
  } = useCornerstoneStackViewport({
    isEnabled: Boolean(series),
    renderingEngineId,
    viewportId,
    toolGroupId,
    onFrameIndexChange: setCurrentFrame,
    onZoomChange: setZoom,
    onViewportChange: handleViewportChange,
    onInitError: setViewerError,
  });

  const { applyToolSelection, applyWindowLevelPreset, applyWindowLevel } =
    useCornerstoneViewerTools({
      toolGroupRef,
      stackViewportRef,
      presets: windowLevelPresets,
    });

  const persistedWL = modality ? preferences.viewportWL[modality] : undefined;
  const isDefaultPreset = selectedPresetId === windowLevelPresets[0].id;

  // Apply persisted (per-modality) window/level when the user has not explicitly
  // picked a preset; otherwise fall back to the selected preset.
  const applyInitialWindowLevel = useCallback(() => {
    if (isDefaultPreset && persistedWL) {
      applyWindowLevel(persistedWL.windowWidth, persistedWL.windowCenter);
    } else {
      applyWindowLevelPreset(selectedPresetId);
    }
  }, [applyWindowLevel, applyWindowLevelPreset, isDefaultPreset, persistedWL, selectedPresetId]);

  const { isInitializing: isInitializingStack, isLoaded: isStackLoaded } = useCornerstoneStackSetup(
    {
      isReady: isViewportReady,
      imageIds,
      stackViewportRef,
      initialParallelScaleRef,
      activeToolRef,
      applyToolSelection,
      applyInitialWindowLevel,
      onError: setViewerError,
    },
  );

  const hasStack = imageIds.length > 0;
  const totalFrames = hasStack ? imageIds.length : series?.frameCount || 1;
  const isLoading = isFetchingInstances || isInitializingCornerstone || isInitializingStack;
  const effectiveError = viewerError ?? loadError;

  // Get current instance ID from imageRefs
  const currentInstanceId = imageRefs[currentFrame]?.instanceId;

  // Annotation mode
  const {
    isAnnotationMode,
    setIsAnnotationMode,
    activeAnnotationTool,
    setActiveAnnotationTool,
    pendingAnnotation,
    savePendingAnnotation,
    cancelPendingAnnotation,
    annotations,
    isLoading: annotationsLoading,
    refreshAnnotations,
  } = useAnnotationMode({
    studyId: series?.studyId || null,
    seriesId: series?.id || null,
    instanceId: currentInstanceId,
    currentFrameIndex: currentFrame,
    viewportElement: viewportRef.current,
    enabled: hasStack,
  });

  const { setFrameIndex, handlePrevFrame, handleNextFrame } = useStackFrameNavigation({
    currentFrame,
    setCurrentFrame,
    hasStack,
    // For a moment after a switch the images are still those of the last series.
    isStackLoaded: isStackLoaded && imageRefs[0]?.seriesId === series?.id,
    totalFrames,
    stackViewportRef,
    requestedFrame,
    linkedFrame,
    onFrameChange,
  });

  // Goes by the image on screen, which lags behind `currentFrame` while loading.
  const imagePlacement = useImagePlacement(viewportRef, stackViewportRef, isStackLoaded);
  const shownImage = imagePlacement
    ? imageRefs.find((ref) => ref.imageId === imagePlacement.imageId)
    : undefined;
  const shownFindings = shownImage
    ? findings.filter((finding) => isSameImage(finding.image, shownImage))
    : [];

  useEffect(() => {
    activeToolRef.current = activeTool;
  }, [activeTool]);

  useStackPrefetch({
    enabled: hasStack,
    imageIds,
    currentFrame,
    totalFrames,
  });

  const handleExportAnnotations = useCallback(() => {
    const element = viewportRef.current;
    if (!element || !series) {
      return;
    }
    try {
      exportAnnotations({ element, series });
    } catch (err) {
      logger.error("Annotation export failed", err);
    }
  }, [series, viewportRef]);

  useEffect(() => {
    setCurrentFrame(0);
    setZoom(1);
    setViewerError(null);
  }, [series?.id]);

  useEffect(() => {
    onImageRefsChange?.(imageRefs);
  }, [imageRefs, onImageRefsChange]);

  // Update active tool bindings
  useEffect(() => {
    applyToolSelection(activeTool);
  }, [activeTool, applyToolSelection]);

  useEffect(() => {
    if (!hasStack) {
      return;
    }
    applyInitialWindowLevel();
  }, [applyInitialWindowLevel, hasStack]);

  useApplyViewportSyncState({
    syncState,
    stackViewportRef,
    initialParallelScaleRef,
    syncingRef,
  });

  const handleReset = useViewerReset({
    stackViewportRef,
    setActiveTool,
    defaultPresetId: windowLevelPresets[0].id,
    setSelectedPresetId,
    setFrameIndex,
    setZoom,
  });

  // Handle tool selection (navigation or annotation)
  const handleToolSelect = useCallback(
    (toolId: string) => {
      const isAnnotationTool = annotationTools.some((t) => t.id === toolId);
      if (isAnnotationTool) {
        setActiveAnnotationTool(toolId as AnnotationToolId);
        setActiveTool(toolId as AllToolId);
      } else {
        setActiveAnnotationTool(null);
        setActiveTool(toolId as AllToolId);
      }
    },
    [setActiveAnnotationTool],
  );

  // Handle annotation mode toggle
  const handleAnnotationModeToggle = useCallback(() => {
    const newMode = !isAnnotationMode;
    setIsAnnotationMode(newMode);
    if (newMode && annotationTools.length > 0) {
      // Activate first annotation tool
      const firstTool = annotationTools[0].id;
      setActiveAnnotationTool(firstTool);
      setActiveTool(firstTool);
    } else {
      // Revert to navigation tool
      setActiveAnnotationTool(null);
      setActiveTool(preferences.defaultTool as Tool);
    }
  }, [isAnnotationMode, setIsAnnotationMode, setActiveAnnotationTool, preferences.defaultTool]);

  // Handle saving pending annotation
  const handleSaveAnnotation = useCallback(
    async (label: string, category: AnnotationCategory) => {
      await savePendingAnnotation(label, category);
    },
    [savePendingAnnotation],
  );

  // Handle annotation selection from panel
  const handleAnnotationSelect = useCallback(
    (annotation: TrainingAnnotation) => {
      // Jump to the frame where this annotation is
      if (annotation.frameIndex !== currentFrame) {
        setFrameIndex(annotation.frameIndex);
      }
    },
    [currentFrame, setFrameIndex],
  );

  // Keyboard shortcuts
  useKeyboardShortcuts({
    onPrevFrame: scrollsWithKeys ? handlePrevFrame : undefined,
    onNextFrame: scrollsWithKeys ? handleNextFrame : undefined,
    onZoomTool: () => handleToolSelect("zoom"),
    onPanTool: () => handleToolSelect("pan"),
    onMeasureTool: () => handleToolSelect("measure"),
    onResetView: handleReset,
  });

  if (!series) {
    return <ViewerEmptyState title={t("emptyState.selectSeries")} />;
  }

  const viewerContent = (
    <div className="h-full flex flex-col bg-viewer relative">
      {/* Toolbar */}
      <DicomViewerToolbar
        tools={viewerTools}
        annotationTools={annotationTools}
        activeToolId={activeTool}
        onToolSelect={handleToolSelect}
        onReset={handleReset}
        presets={windowLevelPresets}
        selectedPresetId={selectedPresetId}
        onPresetChange={setSelectedPresetId}
        onExportAnnotations={handleExportAnnotations}
        hasStack={hasStack}
        annotationMode={isAnnotationMode}
        onAnnotationModeToggle={handleAnnotationModeToggle}
        findingsCount={shownFindings.length}
        showFindingsOverlay={showFindingsOverlay}
        onFindingsOverlayToggle={() => setShowFindingsOverlay((prev) => !prev)}
        onAnalyzeFrame={onAnalyzeFrame}
        currentImageRef={imageRefs[currentFrame]}
        isAnalyzingFrame={isAnalyzingFrame}
      />

      {/* Series Info */}
      <div className="absolute top-4 right-4 z-10 bg-card/90 backdrop-blur-xs rounded-lg px-3 py-2 border border-border">
        <p className="text-sm font-medium">{series.seriesDescription}</p>
        <p className="text-xs text-muted-foreground">
          {series.modality} • {t("series.seriesNumber", { number: series.seriesNumber })}
        </p>
      </div>

      {progress && (
        <ProgressOverlay
          asrStatus={progress.asrStatus}
          asrConfidence={progress.asrConfidence}
          aiStatus={progress.aiStatus}
          qaStatus={progress.qaStatus}
          className="absolute top-20 right-4 z-10"
        />
      )}

      {/* Main Viewer Area */}
      <div className="flex-1 relative bg-viewer">
        <div ref={viewportRef} className="h-full w-full cursor-crosshair" />

        {showFindingsOverlay && imagePlacement && !isLoading && (
          <AIFindingsOverlay findings={shownFindings} placement={imagePlacement} />
        )}

        <DicomViewerStateOverlay isLoading={isLoading} hasStack={hasStack} error={effectiveError} />
      </div>

      <DicomViewerFrameOverlays
        hasStack={hasStack}
        totalFrames={totalFrames}
        currentFrame={currentFrame}
        zoom={zoom}
        isLoading={isLoading}
        onPrevFrame={handlePrevFrame}
        onNextFrame={handleNextFrame}
        onSelectFrame={setFrameIndex}
      />

      {/* Annotation Label Dialog */}
      <AnnotationLabelDialog
        open={Boolean(pendingAnnotation)}
        onOpenChange={(open) => {
          if (!open) cancelPendingAnnotation();
        }}
        pendingAnnotation={pendingAnnotation}
        onSave={handleSaveAnnotation}
        onCancel={cancelPendingAnnotation}
      />
    </div>
  );

  // If annotation panel is enabled, show it in a resizable layout
  if (showAnnotationPanel && isAnnotationMode) {
    return (
      <ResizablePanelGroup orientation="horizontal" className="h-full">
        {/* Sizes are strings so they stay percentages — react-resizable-panels v4
            interprets bare numbers as pixels. */}
        <ResizablePanel defaultSize="75%" minSize="50%">
          {viewerContent}
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize="25%" minSize="15%" maxSize="40%">
          <AnnotationPanel
            studyId={series.studyId}
            seriesId={series.id}
            currentFrameIndex={currentFrame}
            onAnnotationSelect={handleAnnotationSelect}
            className="h-full bg-card border-l border-border"
          />
        </ResizablePanel>
      </ResizablePanelGroup>
    );
  }

  return viewerContent;
}
