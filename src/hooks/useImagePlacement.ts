import { useEffect, useState } from "react";
import type { RefObject } from "react";
import { Enums, utilities, type StackViewport } from "@cornerstonejs/core";

type Point = [number, number];

/** Which image is on screen, and where its corners are, in CSS pixels. */
export interface ImagePlacement {
  imageId: string;
  topLeft: Point;
  topRight: Point;
  bottomLeft: Point;
}

const readPlacement = (viewport: StackViewport): ImagePlacement | null => {
  const imageId = viewport.getCurrentImageId();
  const image = viewport.getImageData();
  if (!imageId || !image?.imageData) return null;
  const [columns, rows] = image.dimensions;
  // Whole numbers are pixel centres, so the image begins half a pixel earlier.
  const corner = (column: number, row: number): Point => {
    const world = utilities.transformIndexToWorld(image.imageData, [column - 0.5, row - 0.5, 0]);
    const [x, y] = viewport.worldToCanvas(world);
    return [x, y];
  };
  return {
    imageId,
    topLeft: corner(0, 0),
    topRight: corner(columns, 0),
    bottomLeft: corner(0, rows),
  };
};

/** Follows the image through scrolling, zooming, panning and resizing. */
export function useImagePlacement(
  elementRef: RefObject<HTMLDivElement | null>,
  stackViewportRef: RefObject<StackViewport | null>,
  isEnabled: boolean,
): ImagePlacement | null {
  const [placement, setPlacement] = useState<ImagePlacement | null>(null);

  useEffect(() => {
    const element = elementRef.current;
    if (!isEnabled || !element) return;

    const update = () => {
      const viewport = stackViewportRef.current;
      const next = viewport && readPlacement(viewport);
      setPlacement((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    update();
    element.addEventListener(Enums.Events.IMAGE_RENDERED, update);
    return () => {
      element.removeEventListener(Enums.Events.IMAGE_RENDERED, update);
      setPlacement(null);
    };
  }, [elementRef, isEnabled, stackViewportRef]);

  return placement;
}
