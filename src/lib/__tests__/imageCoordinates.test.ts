import { describe, it, expect } from "vitest";
import { worldToPixel } from "../imageCoordinates";

describe("worldToPixel", () => {
  it("undoes position and spacing, row and column spacing kept apart", () => {
    const plane = {
      rowCosines: [1, 0, 0],
      columnCosines: [0, 1, 0],
      imagePositionPatient: [-100, -120, 42],
      columnPixelSpacing: 0.5,
      rowPixelSpacing: 2,
    };

    // Column 40, row 30.
    expect(worldToPixel([-80, -60, 42], plane)).toEqual({ x: 40, y: 30, z: 0 });
  });

  it("follows the orientation of a sagittal image", () => {
    const plane = {
      rowCosines: [0, 1, 0],
      columnCosines: [0, 0, -1],
      imagePositionPatient: [10, -50, 200],
      columnPixelSpacing: 1,
      rowPixelSpacing: 1,
    };

    expect(worldToPixel([10, -30, 195], plane)).toEqual({ x: 20, y: 5, z: 0 });
  });

  it("treats world as pixels when there is no spacing, as the viewport does", () => {
    const plane = {
      rowCosines: [1, 0, 0],
      columnCosines: [0, 1, 0],
      imagePositionPatient: [0, 0, 0],
    };

    expect(worldToPixel(new Float32Array([12, 34, 0]), plane)).toEqual({ x: 12, y: 34, z: 0 });
  });
});
