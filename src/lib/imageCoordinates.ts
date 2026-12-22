import type { Point3D } from "@/types/annotations";

/** The part of Cornerstone's `imagePlaneModule` that places pixels in the patient. */
export interface ImagePlane {
  /** Direction along a row, i.e. of increasing column index. */
  rowCosines: ArrayLike<number>;
  /** Direction down a column, i.e. of increasing row index. */
  columnCosines: ArrayLike<number>;
  /** Centre of the first pixel. */
  imagePositionPatient: ArrayLike<number>;
  /** Distance between columns, so the step along `rowCosines`. */
  columnPixelSpacing?: number;
  /** Distance between rows, so the step along `columnCosines`. */
  rowPixelSpacing?: number;
}

/**
 * Convert a patient-space point (mm) to pixel indices on the image it was drawn
 * on: x is the column, y the row, and whole numbers are pixel centres.
 *
 * Cornerstone's `worldToImageCoords` is not used because it divides each
 * direction by the other one's spacing, which is wrong for non-square pixels.
 */
export const worldToPixel = (point: ArrayLike<number>, plane: ImagePlane): Point3D => {
  const offsetAlong = (direction: ArrayLike<number>) =>
    [0, 1, 2].reduce(
      (sum, axis) =>
        sum + ((point[axis] ?? 0) - plane.imagePositionPatient[axis]) * direction[axis],
      0,
    );

  return {
    x: offsetAlong(plane.rowCosines) / (plane.columnPixelSpacing || 1),
    y: offsetAlong(plane.columnCosines) / (plane.rowPixelSpacing || 1),
    z: 0,
  };
};
