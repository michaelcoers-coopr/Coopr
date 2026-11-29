import { MIN_JOINT_CONFIDENCE, MIN_USABLE_FRAMES } from './constants';
import type { JointName, Keypoint, PoseFrame } from './types';

export function joint(frame: PoseFrame, name: JointName): Keypoint | null {
  const found = frame.joints.find((item) => item.name === name);
  if (!found || found.confidence < MIN_JOINT_CONFIDENCE) return null;
  if (!Number.isFinite(found.x) || !Number.isFinite(found.y)) return null;
  return found;
}

export function midpoint(frame: PoseFrame, a: JointName, b: JointName): { x: number; y: number } | null {
  const left = joint(frame, a);
  const right = joint(frame, b);
  if (!left || !right) return null;
  return { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 };
}

/**
 * Hands are the midpoint of the wrists.
 * One confident wrist is enough when the other drops out of the track.
 */
export function hands(frame: PoseFrame): { x: number; y: number } | null {
  const left = joint(frame, 'leftWrist');
  const right = joint(frame, 'rightWrist');
  if (left && right) return { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 };
  const only = left ?? right;
  return only ? { x: only.x, y: only.y } : null;
}

export function usableFrames(frames: readonly PoseFrame[]): PoseFrame[] {
  return [...frames]
    .filter((frame) => Number.isFinite(frame.timeMs) && hands(frame) != null)
    .sort((a, b) => a.timeMs - b.timeMs);
}

export function enoughFrames(frames: readonly PoseFrame[]): boolean {
  return usableFrames(frames).length >= MIN_USABLE_FRAMES;
}

/**
 * Shoulder-to-hip length at this frame.
 * The number is in whatever unit the joints use. A later ratio divides by it.
 */
export function torsoScale(frame: PoseFrame): number | null {
  const shoulder = midpoint(frame, 'leftShoulder', 'rightShoulder');
  const hip = midpoint(frame, 'leftHip', 'rightHip');
  if (!shoulder || !hip) return null;
  const scale = Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y);
  if (!Number.isFinite(scale) || scale <= 1e-6) return null;
  return scale;
}
