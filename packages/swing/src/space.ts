import type { PoseFrame } from './types';

export type SwingHand = 'right' | 'left';

export interface FrameSize {
  width: number;
  height: number;
}

/** Vision-style points sit in 0–1. Pixel joints are larger than the frame edge. */
export function looksNormalized(frames: readonly PoseFrame[]): boolean {
  let max = 0;
  let count = 0;
  for (const frame of frames) {
    for (const point of frame.joints) {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
      max = Math.max(max, Math.abs(point.x), Math.abs(point.y));
      count += 1;
    }
  }
  return count > 0 && max <= 1.5;
}

/**
 * Put joints into one plane before dividing by body scale.
 * Normalized x is a fraction of width and y a fraction of height, so x is
 * multiplied by width/height. A left-handed golfer is mirrored so +x stays the lead side.
 */
export function toBodySpace(frames: readonly PoseFrame[], options?: { size?: FrameSize | null; hand?: SwingHand | null }): PoseFrame[] {
  const normalized = looksNormalized(frames);
  const width = options?.size?.width ?? 0;
  const height = options?.size?.height ?? 0;
  const aspect = normalized && width > 0 && height > 0 ? width / height : 1;
  const mirror = options?.hand === 'left' ? -1 : 1;
  return frames.map((frame) => ({
    timeMs: frame.timeMs,
    joints: frame.joints.map((point) => ({
      ...point,
      x: point.x * aspect * mirror,
    })),
  }));
}

/** AVAssetTrack.preferredTransform → the upright image orientation Vision should use. */
export function orientationFromTransform(transform: { a: number; b: number; c: number; d: number }): 'up' | 'down' | 'left' | 'right' {
  const { a, b, c, d } = transform;
  if (a === 0 && b === 1 && c === -1 && d === 0) return 'right';
  if (a === 0 && b === -1 && c === 1 && d === 0) return 'left';
  if (a === -1 && b === 0 && c === 0 && d === -1) return 'down';
  return 'up';
}
