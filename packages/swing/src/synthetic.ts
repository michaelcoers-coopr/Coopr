import type { JointName, PoseFrame } from './types';

export type SyntheticFlaw = 'none' | 'head-drift' | 'early-extension' | 'reverse-pivot' | 'low-confidence';

/**
 * A face-on stick figure in image pixels.
 * Torso is about 100 px. +x is the lead side. +y is down.
 * This is not a recorded golfer.
 */
/** Upright phone frame used when the stick figure is written as Vision 0–1 points. */
export const NORMALIZED_SIZE = { width: 1080, height: 1920 } as const;

/** The same stick figure, divided into a 1080×1920 frame. +x is still image-right before handedness. */
export function normalizedSwing(flaw: SyntheticFlaw = 'none'): PoseFrame[] {
  const { width, height } = NORMALIZED_SIZE;
  return syntheticSwing(flaw).map((frame) => ({
    timeMs: frame.timeMs,
    joints: frame.joints.map((point) => ({
      ...point,
      x: (point.x + width / 2) / width,
      y: point.y / height,
    })),
  }));
}

export function syntheticSwing(flaw: SyntheticFlaw = 'none'): PoseFrame[] {
  const times = [0, 100, 250, 450, 800, 900, 1000, 1200, 1400];
  return times.map((timeMs) => frameAt(timeMs, flaw));
}

function frameAt(timeMs: number, flaw: SyntheticFlaw): PoseFrame {
  const phase = timeMs <= 100 ? 'address' : timeMs <= 800 ? 'back' : timeMs <= 1000 ? 'down' : 'finish';
  const handY =
    timeMs <= 0 ? 260 : timeMs <= 100 ? 220 : timeMs <= 250 ? 160 : timeMs <= 450 ? 100 : timeMs <= 800 ? 40 : timeMs <= 900 ? 180 : timeMs <= 1000 ? 270 : timeMs <= 1200 ? 110 : 70;
  const hipX = flaw === 'reverse-pivot' && phase === 'back' ? 20 : 0;
  const hipY = flaw === 'early-extension' && phase === 'down' ? 175 : 200;
  const noseX = flaw === 'head-drift' && phase === 'down' ? 22 : 0;
  const confidence = flaw === 'low-confidence' ? 0.2 : 0.95;
  const joints: Array<[JointName, number, number]> = [
    ['nose', noseX, 40],
    ['neck', 0, 70],
    ['leftShoulder', -30, 100],
    ['rightShoulder', 30, 100],
    ['leftHip', hipX - 20, hipY],
    ['rightHip', hipX + 20, hipY],
    ['leftWrist', -10, handY],
    ['rightWrist', 10, handY],
    ['leftAnkle', -15, 340],
    ['rightAnkle', 15, 340],
  ];
  return {
    timeMs,
    joints: joints.map(([name, x, y]) => ({ name, x, y, confidence })),
  };
}
