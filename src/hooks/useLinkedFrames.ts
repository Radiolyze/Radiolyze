import { useCallback, useRef, useState } from "react";
import type { FrameChangeHandler, FrameRequest } from "@/types/viewerSync";

type Side = "current" | "prior";

interface Position {
  seriesId: string;
  frame: number;
  total: number;
}

interface UseLinkedFramesOptions {
  currentSeriesId?: string;
  priorSeriesId?: string;
  isLinked: boolean;
}

const other = (side: Side): Side => (side === "current" ? "prior" : "current");

/** The image at the same relative position in a stack of `total` images. */
export const matchingFrame = (position: Omit<Position, "seriesId">, total: number): number =>
  position.total > 1 ? Math.round((position.frame / (position.total - 1)) * (total - 1)) : 0;

/**
 * Scrolls two stacks together, whichever of them the user scrolls.
 *
 * Only moves made by the user are passed on. A viewer that follows also reports
 * its position, possibly late, and that must not move the other one back.
 */
export function useLinkedFrames({
  currentSeriesId,
  priorSeriesId,
  isLinked,
}: UseLinkedFramesOptions) {
  const positions = useRef<Partial<Record<Side, Position>>>({});
  const [requests, setRequests] = useState<Partial<Record<Side, FrameRequest>>>({});

  const follow = useCallback((leader: Side) => {
    const follower = other(leader);
    const from = positions.current[leader];
    const to = positions.current[follower];
    if (!from || !to) return;
    const index = matchingFrame(from, to.total);
    if (index === to.frame) return;
    positions.current[follower] = { ...to, frame: index };
    setRequests((prev) => ({ ...prev, [follower]: { index } }));
  }, []);

  const report = useCallback(
    (side: Side, position: Position) => {
      const last = positions.current[side];
      const isNewSeries = last?.seriesId !== position.seriesId;
      if (!isNewSeries && last.frame === position.frame && last.total === position.total) return;
      positions.current[side] = position;
      if (!isLinked) return;
      // A prior that has just been loaded opens where the current study is.
      follow(side === "prior" && isNewSeries ? "current" : side);
    },
    [follow, isLinked],
  );

  const onCurrentFrameChange = useCallback<FrameChangeHandler>(
    (frame, total, isFollowing) => {
      if (currentSeriesId && !isFollowing)
        report("current", { seriesId: currentSeriesId, frame, total });
    },
    [currentSeriesId, report],
  );
  const onPriorFrameChange = useCallback<FrameChangeHandler>(
    (frame, total, isFollowing) => {
      if (priorSeriesId && !isFollowing) report("prior", { seriesId: priorSeriesId, frame, total });
    },
    [priorSeriesId, report],
  );

  /** For when the viewers are about to load their series again. */
  const reset = useCallback(() => {
    positions.current = {};
    setRequests({});
  }, []);

  return {
    onCurrentFrameChange,
    onPriorFrameChange,
    currentRequest: requests.current,
    priorRequest: requests.prior,
    /** Moves the prior to where the current study is, e.g. after linking them. */
    alignPrior: useCallback(() => follow("current"), [follow]),
    reset,
  };
}
