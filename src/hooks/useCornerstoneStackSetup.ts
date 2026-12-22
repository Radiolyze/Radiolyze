import i18n from "@/i18n";
import { useEffect, useRef, useState } from "react";
import type { MutableRefObject, RefObject } from "react";
import type { StackViewport } from "@cornerstonejs/core";
import type { AllToolId } from "@/types/viewer";
import { logger } from "@/lib/logger";

interface UseCornerstoneStackSetupOptions {
  isReady: boolean;
  imageIds: string[];
  stackViewportRef: MutableRefObject<StackViewport | null>;
  initialParallelScaleRef: MutableRefObject<number | null>;
  activeToolRef: RefObject<AllToolId>;
  applyToolSelection: (tool: AllToolId) => void;
  /** Window/level to start with once the stack is loaded. */
  applyInitialWindowLevel: () => void;
  onError?: (message: string | null) => void;
}

export const useCornerstoneStackSetup = ({
  isReady,
  imageIds,
  stackViewportRef,
  initialParallelScaleRef,
  activeToolRef,
  applyToolSelection,
  applyInitialWindowLevel,
  onError,
}: UseCornerstoneStackSetupOptions) => {
  const [isInitializing, setIsInitializing] = useState(false);
  const [loadedImageIds, setLoadedImageIds] = useState<string[] | null>(null);

  // Loading the stack goes back to the first image, so only new images may
  // trigger it, not a changed window setting.
  const latest = useRef({ applyToolSelection, applyInitialWindowLevel, onError });
  useEffect(() => {
    latest.current = { applyToolSelection, applyInitialWindowLevel, onError };
  });

  useEffect(() => {
    const viewport = stackViewportRef.current;
    if (!isReady || !viewport || imageIds.length === 0) {
      return;
    }

    let isActive = true;

    const setupStack = async () => {
      setIsInitializing(true);
      latest.current.onError?.(null);

      try {
        if (activeToolRef.current) {
          latest.current.applyToolSelection(activeToolRef.current);
        }
        await viewport.setStack(imageIds, 0);
        viewport.render();
        latest.current.applyInitialWindowLevel();

        const camera = viewport.getCamera();
        if (isActive) {
          initialParallelScaleRef.current = camera?.parallelScale ?? null;
          setLoadedImageIds(imageIds);
        }
      } catch (error) {
        logger.warn("Cornerstone stack setup failed", error);
        if (isActive) {
          latest.current.onError?.(i18n.t("errors:viewer.initFailed"));
        }
      } finally {
        if (isActive) {
          setIsInitializing(false);
        }
      }
    };

    setupStack();

    return () => {
      isActive = false;
      setLoadedImageIds(null);
    };
  }, [activeToolRef, imageIds, isReady, initialParallelScaleRef, stackViewportRef]);

  return { isInitializing, isLoaded: imageIds.length > 0 && loadedImageIds === imageIds };
};
