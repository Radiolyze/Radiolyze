import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { StackViewport } from "@cornerstonejs/core";
import { useStackFrameNavigation } from "@/hooks/useStackFrameNavigation";
import type { FrameRequest } from "@/types/viewerSync";

const setup = (initial: {
  requestedFrame?: FrameRequest;
  linkedFrame?: FrameRequest;
  isStackLoaded: boolean;
}) => {
  const viewport = { setImageIdIndex: vi.fn(async () => "") };
  const onFrameChange = vi.fn();
  const hook = renderHook(
    (props: typeof initial) => {
      const [currentFrame, setCurrentFrame] = useState(0);
      const navigation = useStackFrameNavigation({
        ...props,
        currentFrame,
        setCurrentFrame,
        hasStack: true,
        totalFrames: 10,
        stackViewportRef: { current: viewport as unknown as StackViewport },
        onFrameChange,
      });
      return { currentFrame, ...navigation };
    },
    { initialProps: initial },
  );
  return { ...hook, viewport, onFrameChange };
};

describe("useStackFrameNavigation", () => {
  it("jumps to a requested image once and then lets the user scroll on", () => {
    const requestedFrame = { index: 4 };
    const { result, rerender } = setup({ requestedFrame, isStackLoaded: true });
    expect(result.current.currentFrame).toBe(4);

    act(() => result.current.handleNextFrame());
    expect(result.current.currentFrame).toBe(5);

    rerender({ requestedFrame: { index: 4 }, isStackLoaded: true });
    expect(result.current.currentFrame).toBe(4);
  });

  it("tells a move of the linked viewer from one of the user", () => {
    const { result, onFrameChange } = setup({ linkedFrame: { index: 4 }, isStackLoaded: true });
    expect(onFrameChange).toHaveBeenLastCalledWith(4, 10, true);

    act(() => result.current.handleNextFrame());
    expect(onFrameChange).toHaveBeenLastCalledWith(5, 10, false);
    // Back on the same image, but by the user.
    act(() => result.current.handlePrevFrame());
    expect(onFrameChange).toHaveBeenLastCalledWith(4, 10, false);
  });

  it("waits with the jump and with its reports until the images are loaded", () => {
    const requestedFrame = { index: 4 };
    const { result, rerender, viewport, onFrameChange } = setup({
      requestedFrame,
      isStackLoaded: false,
    });
    expect(viewport.setImageIdIndex).not.toHaveBeenCalled();
    expect(onFrameChange).not.toHaveBeenCalled();

    rerender({ requestedFrame, isStackLoaded: true });
    expect(result.current.currentFrame).toBe(4);
    expect(viewport.setImageIdIndex).toHaveBeenCalledWith(4);
    expect(onFrameChange).toHaveBeenLastCalledWith(4, 10, false);
  });
});
