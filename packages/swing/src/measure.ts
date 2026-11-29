import { phaseAt } from './phases';
import { joint, midpoint, torsoScale } from './pose';
import type { PhaseMark, PoseFrame } from './types';

export interface BodyShift {
  lateral: number | null;
  lift: number | null;
}

export interface SwingMeasure {
  estimated: true;
  /** Body-heights. A calibrated yard scale is not available. */
  unit: 'body';
  backswingMs: number | null;
  downswingMs: number | null;
  tempoRatio: number | null;
  head: { top: BodyShift; impact: BodyShift };
  chest: { top: BodyShift; impact: BodyShift };
  hip: { top: BodyShift; impact: BodyShift };
  refused: string[];
}

function relative(addressPoint: { x: number; y: number } | null, point: { x: number; y: number } | null, scale: number): BodyShift {
  if (!addressPoint || !point) return { lateral: null, lift: null };
  return {
    lateral: (point.x - addressPoint.x) / scale,
    lift: (addressPoint.y - point.y) / scale,
  };
}

function frameFor(frames: readonly PoseFrame[], mark: PhaseMark | null): PoseFrame | undefined {
  if (!mark || mark.frameIndex < 0) return undefined;
  return frames[mark.frameIndex];
}

/** Positive lateral is toward the lead side. Positive lift is up the frame. */
export function measureSwing(frames: readonly PoseFrame[], marks: readonly PhaseMark[]): SwingMeasure {
  const address = frameFor(frames, phaseAt(marks, 'address'));
  const top = frameFor(frames, phaseAt(marks, 'top'));
  const impact = frameFor(frames, phaseAt(marks, 'impact'));
  const scale = address ? torsoScale(address) : null;
  const empty = { lateral: null, lift: null };
  if (!address || !top || !impact || scale == null) {
    return {
      estimated: true,
      unit: 'body',
      backswingMs: null,
      downswingMs: null,
      tempoRatio: null,
      head: { top: empty, impact: empty },
      chest: { top: empty, impact: empty },
      hip: { top: empty, impact: empty },
      refused: ['Address, top, or impact was not confident enough to measure.'],
    };
  }
  const addressMs = phaseAt(marks, 'address')?.timeMs ?? 0;
  const topMs = phaseAt(marks, 'top')?.timeMs ?? 0;
  const impactMs = phaseAt(marks, 'impact')?.timeMs ?? 0;
  const backswingMs = topMs - addressMs;
  const downswingMs = impactMs - topMs;
  return {
    estimated: true,
    unit: 'body',
    backswingMs,
    downswingMs,
    tempoRatio: downswingMs > 0 ? backswingMs / downswingMs : null,
    head: {
      top: relative(joint(address, 'nose'), joint(top, 'nose'), scale),
      impact: relative(joint(address, 'nose'), joint(impact, 'nose'), scale),
    },
    chest: {
      top: relative(midpoint(address, 'leftShoulder', 'rightShoulder'), midpoint(top, 'leftShoulder', 'rightShoulder'), scale),
      impact: relative(midpoint(address, 'leftShoulder', 'rightShoulder'), midpoint(impact, 'leftShoulder', 'rightShoulder'), scale),
    },
    hip: {
      top: relative(midpoint(address, 'leftHip', 'rightHip'), midpoint(top, 'leftHip', 'rightHip'), scale),
      impact: relative(midpoint(address, 'leftHip', 'rightHip'), midpoint(impact, 'leftHip', 'rightHip'), scale),
    },
    refused: [],
  };
}
