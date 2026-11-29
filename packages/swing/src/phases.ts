import { MIN_HAND_TRAVEL_BODIES } from './constants';
import { hands, torsoScale, usableFrames } from './pose';
import type { PhaseMark, PoseFrame } from './types';

/**
 * Address is the lowest hands before the top.
 * Top is the highest hands.
 * Impact is the lowest hands after the top.
 * Finish is the highest hands after impact, or the last frame.
 * Image +y is down, so the highest hands are the smallest y.
 */
export function detectPhases(frames: readonly PoseFrame[]): { ok: true; marks: PhaseMark[] } | { ok: false; reason: string } {
  const usable = usableFrames(frames);
  if (usable.length < 8) return { ok: false, reason: 'Not enough confident frames to mark the swing.' };
  const ys = usable.map((frame) => hands(frame)?.y ?? 0);
  const travel = Math.max(...ys) - Math.min(...ys);
  const scale = usable.map((frame) => torsoScale(frame)).find((value) => value != null) ?? null;
  if (scale == null || travel / scale < MIN_HAND_TRAVEL_BODIES) {
    return { ok: false, reason: 'The hands did not travel a full swing in the confident frames.' };
  }
  let topIndex = 0;
  for (let index = 1; index < ys.length; index += 1) {
    if ((ys[index] ?? 0) < (ys[topIndex] ?? 0)) topIndex = index;
  }
  if (topIndex < 1 || topIndex > ys.length - 3) return { ok: false, reason: 'The hands never clearly reached the top.' };
  let addressIndex = 0;
  for (let index = 1; index < topIndex; index += 1) {
    if ((ys[index] ?? 0) > (ys[addressIndex] ?? 0)) addressIndex = index;
  }
  let impactIndex = topIndex + 1;
  for (let index = topIndex + 1; index < ys.length; index += 1) {
    if ((ys[index] ?? 0) > (ys[impactIndex] ?? 0)) impactIndex = index;
  }
  if (impactIndex <= topIndex) return { ok: false, reason: 'The hands never came back down.' };
  let finishIndex = impactIndex;
  for (let index = impactIndex + 1; index < ys.length; index += 1) {
    if ((ys[index] ?? 0) < (ys[finishIndex] ?? 0)) finishIndex = index;
  }
  const mark = (phase: PhaseMark['phase'], index: number): PhaseMark => {
    const frame = usable[index];
    return { phase, timeMs: frame?.timeMs ?? 0, frameIndex: frames.indexOf(frame as PoseFrame) };
  };
  return {
    ok: true,
    marks: [mark('address', addressIndex), mark('top', topIndex), mark('impact', impactIndex), mark('finish', finishIndex)],
  };
}

export function phaseAt(marks: readonly PhaseMark[], phase: PhaseMark['phase']): PhaseMark | null {
  return marks.find((mark) => mark.phase === phase) ?? null;
}
