import { useCallback, useEffect, useRef } from "react";
import type { RefObject, Dispatch, SetStateAction } from "react";
import type { StackViewport } from "@cornerstonejs/core";
import type { FrameChangeHandler, FrameRequest } from "@/types/viewerSync";
import { logger } from "@/lib/logger";

interface StackFrameNavigationOptions {
  currentFrame: number;
  setCurrentFrame: Dispatch<SetStateAction<number>>;
  hasStack: boolean;
  /** The viewport holds the images of the current series, so it can jump. */
  isStackLoaded: boolean;
  totalFrames: number;
  stackViewportRef: RefObject<StackViewport | null>;
  /** The user asked for this image elsewhere, e.g. as evidence of an AI text. */
  requestedFrame?: FrameRequest | null;
  /** The image that goes with the one shown in the linked viewer. */
  linkedFrame?: FrameRequest | null;
  /** Called with the first frame once a series is loaded, then on every change. */
  onFrameChange?: FrameChangeHandler;
}

interface StackFrameNavigationResult {
  setFrameIndex: (index: number) => void;
  handlePrevFrame: () => void;
  handleNextFrame: () => void;
}

/** Carries out each request once, so the user can scroll on from there. */
const useFrameRequest = (
  request: FrameRequest | null | undefined,
  isStackLoaded: boolean,
  setFrameIndex: (index: number) => void,
) => {
  const handledRef = useRef<FrameRequest | null>(null);
  useEffect(() => {
    if (!request || !isStackLoaded || handledRef.current === request) return;
    handledRef.current = request;
    setFrameIndex(request.index);
  }, [request, isStackLoaded, setFrameIndex]);
};

export const useStackFrameNavigation = ({
  currentFrame,
  setCurrentFrame,
  hasStack,
  isStackLoaded,
  totalFrames,
  stackViewportRef,
  requestedFrame,
  linkedFrame,
  onFrameChange,
}: StackFrameNavigationOptions): StackFrameNavigationResult => {
  const setFrameIndex = useCallback(
    (index: number) => {
      if (!hasStack) {
        setCurrentFrame(0);
        return;
      }

      const nextIndex = Math.max(0, Math.min(index, totalFrames - 1));
      setCurrentFrame(nextIndex);

      const viewport = stackViewportRef.current;
      if (viewport) {
        viewport.setImageIdIndex(nextIndex).catch((error) => {
          logger.warn("Failed to change frame", error);
        });
      }
    },
    [hasStack, stackViewportRef, totalFrames, setCurrentFrame],
  );

  /** The image the linked viewer sent this one to, until the user moves on. */
  const followedFrameRef = useRef<number | null>(null);
  const followTo = useCallback(
    (index: number) => {
      followedFrameRef.current = index;
      setFrameIndex(index);
    },
    [setFrameIndex],
  );

  useEffect(() => {
    if (!isStackLoaded) return;
    const isFollowing = followedFrameRef.current === currentFrame;
    if (!isFollowing) followedFrameRef.current = null;
    onFrameChange?.(currentFrame, totalFrames, isFollowing);
  }, [currentFrame, isStackLoaded, totalFrames, onFrameChange]);

  useFrameRequest(linkedFrame, isStackLoaded, followTo);
  useFrameRequest(requestedFrame, isStackLoaded, setFrameIndex);

  const handlePrevFrame = useCallback(() => {
    setFrameIndex(currentFrame - 1);
  }, [currentFrame, setFrameIndex]);

  const handleNextFrame = useCallback(() => {
    setFrameIndex(currentFrame + 1);
  }, [currentFrame, setFrameIndex]);

  return { setFrameIndex, handlePrevFrame, handleNextFrame };
};
