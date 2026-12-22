import { useEffect } from "react";
import type { MutableRefObject } from "react";
import type { StackViewport } from "@cornerstonejs/core";
import type { ViewportState } from "@/types/viewerSync";
import { logger } from "@/lib/logger";

interface ApplyViewportSyncOptions {
  syncState?: Partial<ViewportState>;
  stackViewportRef: MutableRefObject<StackViewport | null>;
  initialParallelScaleRef: MutableRefObject<number | null>;
  syncingRef: MutableRefObject<boolean>;
}

export const useApplyViewportSyncState = ({
  syncState,
  stackViewportRef,
  initialParallelScaleRef,
  syncingRef,
}: ApplyViewportSyncOptions) => {
  useEffect(() => {
    const viewport = stackViewportRef.current;
    if (!viewport || !syncState) return;

    syncingRef.current = true;

    try {
      const camera = viewport.getCamera();
      const initialScale = initialParallelScaleRef.current;
      let needsRender = false;

      // Apply zoom
      if (syncState.zoom !== undefined && initialScale) {
        const targetParallelScale = initialScale / syncState.zoom;
        if (camera.parallelScale !== targetParallelScale) {
          viewport.setCamera({ ...camera, parallelScale: targetParallelScale });
          needsRender = true;
        }
      }

      if (syncState.pan !== undefined) {
        viewport.setPan([syncState.pan.x, syncState.pan.y]);
        needsRender = true;
      }

      // Apply window/level (only if an image is loaded)
      // Otherwise Cornerstone throws "Cannot destructure property 'windowCenter' of 'this.csImage'"
      if (syncState.windowLevel !== undefined && viewport.getCurrentImageId?.()) {
        try {
          const halfWidth = syncState.windowLevel.width / 2;
          viewport.setProperties({
            voiRange: {
              lower: syncState.windowLevel.center - halfWidth,
              upper: syncState.windowLevel.center + halfWidth,
            },
          });
          needsRender = true;
        } catch (err) {
          // Image data not yet loaded
          logger.debug("[useApplyViewportSyncState] Failed to apply window/level", err);
        }
      }

      if (needsRender) {
        viewport.render();
      }
    } finally {
      // Reset flag after a small delay to allow events to settle
      requestAnimationFrame(() => {
        syncingRef.current = false;
      });
    }
  }, [initialParallelScaleRef, stackViewportRef, syncState, syncingRef]);
};
