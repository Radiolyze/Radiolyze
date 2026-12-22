import { describe, it, expect, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Enums } from "@cornerstonejs/tools";
import { useAnnotationMode } from "../useAnnotationMode";
import { metaData, cornerstoneToolNames } from "@/services/cornerstone";

vi.mock("@/services/annotationClient", () => ({
  createAnnotation: vi.fn(),
  listAnnotationsForSeries: vi.fn().mockResolvedValue([]),
}));

const IMAGE_ID = "wadors:annotated";

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

const planeProvider = (type: string, imageId: unknown) =>
  type === "imagePlaneModule" && imageId === IMAGE_ID
    ? {
        rowCosines: [1, 0, 0],
        columnCosines: [0, 1, 0],
        imagePositionPatient: [-100, -120, 42],
        rowPixelSpacing: 0.5,
        columnPixelSpacing: 0.5,
      }
    : undefined;

describe("useAnnotationMode", () => {
  it("stores a drawn box in pixels, which is what the training export expects", async () => {
    metaData.addProvider(planeProvider);
    const element = document.createElement("div");
    const { result } = renderHook(
      () =>
        useAnnotationMode({
          studyId: "study",
          seriesId: "series",
          instanceId: "instance",
          currentFrameIndex: 0,
          viewportElement: element,
          enabled: true,
        }),
      { wrapper },
    );
    await act(async () => result.current.setIsAnnotationMode(true));

    act(() => {
      element.dispatchEvent(
        new CustomEvent(Enums.Events.ANNOTATION_COMPLETED, {
          detail: {
            annotation: {
              annotationUID: "uid-1",
              metadata: {
                toolName: cornerstoneToolNames.rectangle,
                referencedImageId: IMAGE_ID,
              },
              data: {
                handles: {
                  points: [
                    [-90, -110, 42],
                    [-70, -95, 42],
                  ],
                },
              },
            },
          },
        }),
      );
    });

    expect(result.current.pendingAnnotation).toMatchObject({
      handles: [
        { x: 20, y: 20 },
        { x: 60, y: 50 },
      ],
      boundingBox: { x: 20, y: 20, width: 40, height: 30 },
    });
    metaData.removeProvider(planeProvider);
  });
});
