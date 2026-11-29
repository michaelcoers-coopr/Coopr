import { MIN_FPS, PREFERRED_FPS } from './constants';
import { detectPhases } from './phases';
import { hands, joint } from './pose';
import type { AnalyzeOptions } from './report';
import { toBodySpace } from './space';
import type { JointName, PoseFrame } from './types';

const REQUIRED: JointName[] = ['nose', 'leftShoulder', 'rightShoulder', 'leftHip', 'rightHip', 'leftAnkle', 'rightAnkle'];

/** True when the body joints sit inside the frame with confidence. */
export function fullBodyInFrame(frame: PoseFrame, width: number, height: number): boolean {
  if (width < 2 || height < 2) return false;
  const marginX = width * 0.04;
  const marginY = height * 0.04;
  return REQUIRED.every((name) => {
    const point = joint(frame, name);
    if (!point) return false;
    return point.x >= marginX && point.x <= width - marginX && point.y >= marginY && point.y <= height - marginY;
  });
}

export function frameRateCheck(fps: number): { ok: boolean; preferred: boolean; note: string } {
  if (!Number.isFinite(fps) || fps < MIN_FPS) {
    return { ok: false, preferred: false, note: 'This clip is under 30 frames a second. Record again in slow motion.' };
  }
  const preferred = (PREFERRED_FPS as readonly number[]).includes(fps);
  if (preferred) return { ok: true, preferred: true, note: `${fps} frames a second. Slow motion is the one to keep.` };
  return { ok: true, preferred: false, note: `${fps} frames a second works. 120 or 240 is clearer.` };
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
