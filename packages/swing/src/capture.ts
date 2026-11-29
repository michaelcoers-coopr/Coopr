import { MIN_FPS, PREFERRED_FPS } from './constants';
import { detectPhases } from './phases';
import { hands, joint } from './pose';
import type { AnalyzeOptions } from './report';
import { looksNormalized, toBodySpace } from './space';
import type { JointName, PoseFrame } from './types';

const REQUIRED: JointName[] = ['nose', 'leftShoulder', 'rightShoulder', 'leftHip', 'rightHip', 'leftAnkle', 'rightAnkle'];

/**
 * True when the body joints sit inside the frame with confidence.
 * 0–1 Vision points are fractions of `width` and `height`. Pixel points are already in that frame.
 */
export function fullBodyInFrame(frame: PoseFrame, width: number, height: number): boolean {
  if (!(width > 0) || !(height > 0)) return false;
  const normalized = looksNormalized([frame]);
  const marginX = width * 0.04;
  const marginY = height * 0.04;
  return REQUIRED.every((name) => {
    const point = joint(frame, name);
    if (!point) return false;
    const x = normalized ? point.x * width : point.x;
    const y = normalized ? point.y * height : point.y;
    return x >= marginX && x <= width - marginX && y >= marginY && y <= height - marginY;
  });
}

/** How many source frames to step at this rate. 240 becomes 60. 120 becomes 60. Slower clips keep every frame. */
export function frameStride(fps: number): number {
  if (!Number.isFinite(fps) || fps < 90) return 1;
  if (fps >= 180) return 4;
  return 2;
}

export function frameRateCheck(fps: number): { ok: boolean; preferred: boolean; note: string } {
  if (!Number.isFinite(fps) || fps < MIN_FPS) {
    return { ok: false, preferred: false, note: 'This clip is under 30 frames a second. Record again in slow motion.' };
  }
  const preferred = (PREFERRED_FPS as readonly number[]).includes(fps);
  const guidance = 'This recorder cannot set the frame rate. Use the phone slow-motion camera when you want 120 or 240.';
  if (preferred) return { ok: true, preferred: true, note: `Aim for ${fps} frames a second. ${guidance}` };
  return { ok: true, preferred: false, note: `${fps} frames a second is usable. ${guidance}` };
}

/** Keep the frames from just before address through just after the finish. */
export function trimSwing(frames: readonly PoseFrame[], options?: AnalyzeOptions): { startMs: number; endMs: number } | null {
  const phases = detectPhases(toBodySpace(frames, { size: options?.size, hand: options?.hand }));
  if (!phases.ok) return null;
  const address = phases.marks.find((mark) => mark.phase === 'address');
  const finish = phases.marks.find((mark) => mark.phase === 'finish');
  if (!address || !finish) return null;
  const pad = 80;
  return { startMs: Math.max(0, address.timeMs - pad), endMs: finish.timeMs + pad };
}

export function handsTravel(frames: readonly PoseFrame[]): number {
  const points = frames.flatMap((frame) => {
    const point = hands(frame);
    return point ? [point.y] : [];
  });
  if (points.length < 2) return 0;
  return Math.max(...points) - Math.min(...points);
}
