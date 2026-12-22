// Types for viewport state synchronization between viewers

export interface ViewportState {
  zoom: number;
  pan: { x: number; y: number };
  windowLevel: { width: number; center: number };
}

/** A jump to an image of the stack. Every object is a new request, also to the same index. */
export interface FrameRequest {
  index: number;
}

/** `isFollowing` tells a move made by the linked viewer from one made by the user. */
export type FrameChangeHandler = (frame: number, total: number, isFollowing: boolean) => void;

export interface SyncOptions {
  frames: boolean;
  zoom: boolean;
  pan: boolean;
  windowLevel: boolean;
}
