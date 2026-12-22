import type { ImageRef } from "@/types/radiology";

type ImageKey = Pick<ImageRef, "seriesId" | "instanceId" | "frameIndex">;

export const isSameImage = (a: ImageKey, b: ImageKey): boolean =>
  a.seriesId === b.seriesId && a.instanceId === b.instanceId && a.frameIndex === b.frameIndex;
