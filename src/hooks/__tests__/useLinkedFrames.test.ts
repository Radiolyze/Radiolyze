import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { matchingFrame, useLinkedFrames } from "@/hooks/useLinkedFrames";

const setup = (initial: Partial<Parameters<typeof useLinkedFrames>[0]> = {}) =>
  renderHook((props) => useLinkedFrames(props), {
    initialProps: { currentSeriesId: "c", priorSeriesId: "p", isLinked: true, ...initial },
  });

describe("matchingFrame", () => {
  it.each([
    [0, 100, 40, 0],
    [99, 100, 40, 39],
    [50, 101, 21, 10],
    [3, 5, 1, 0],
    [0, 1, 40, 0],
  ])("puts %i of %i on %i images at %i", (frame, total, otherTotal, expected) => {
    expect(matchingFrame({ frame, total }, otherTotal)).toBe(expected);
  });
});

describe("useLinkedFrames", () => {
  it("moves the other viewer, and its answer moves nothing back", () => {
    const { result } = setup();
    act(() => result.current.onCurrentFrameChange(0, 101, false));
    act(() => result.current.onPriorFrameChange(0, 11, false));

    act(() => result.current.onCurrentFrameChange(52, 101, false));
    expect(result.current.priorRequest).toEqual({ index: 5 });
    // 5 of 11 would be 50 of 101, not the 52 the user chose. The 3 is a late one.
    act(() => result.current.onPriorFrameChange(3, 11, true));
    act(() => result.current.onPriorFrameChange(5, 11, true));
    expect(result.current.currentRequest).toBeUndefined();

    act(() => result.current.onPriorFrameChange(6, 11, false));
    expect(result.current.currentRequest).toEqual({ index: 60 });
  });

  it("opens a prior where the current study is", () => {
    const { result, rerender } = setup({ priorSeriesId: undefined });
    act(() => result.current.onCurrentFrameChange(40, 101, false));

    rerender({ currentSeriesId: "c", priorSeriesId: "p", isLinked: true });
    act(() => result.current.onPriorFrameChange(0, 51, false));

    expect(result.current.priorRequest).toEqual({ index: 20 });
    expect(result.current.currentRequest).toBeUndefined();
  });

  it("moves nothing while unlinked, and catches up when asked to", () => {
    const { result } = setup({ isLinked: false });
    act(() => result.current.onPriorFrameChange(0, 11, false));
    act(() => result.current.onCurrentFrameChange(50, 101, false));
    expect(result.current.priorRequest).toBeUndefined();

    act(() => result.current.alignPrior());
    expect(result.current.priorRequest).toEqual({ index: 5 });
  });
});
