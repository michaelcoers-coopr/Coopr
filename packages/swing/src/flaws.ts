import { EARLY_EXTENSION_LIFT, HEAD_DRIFT_BODIES, REVERSE_PIVOT_HIP } from './constants';
import type { SwingMeasure } from './measure';

export interface FlawCard {
  id: 'reverse-pivot' | 'early-extension' | 'head-drift';
  title: string;
  /** Provisional cut this card used. Not a published norm. */
  threshold: number;
  measured: number;
  why: string;
  drill: string;
  estimated: true;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** At most three cards. A missing measurement is skipped, not filled in. */
export function flawCards(measure: SwingMeasure): FlawCard[] {
  const cards: FlawCard[] = [];
  const hipTop = measure.hip.top.lateral;
  if (hipTop != null && hipTop > REVERSE_PIVOT_HIP) {
    cards.push({
      id: 'reverse-pivot',
      title: 'Hips drifted toward the target on the way back',
      threshold: REVERSE_PIVOT_HIP,
      measured: round2(hipTop),
      why: 'Estimated. The hips moved toward the lead side before the downswing. That can leave the strike thin or off the toe.',
      drill: 'Pause at the top with the belt buckle still on the trail side, then start down.',
      estimated: true,
    });
  }
  const hipLift = measure.hip.impact.lift;
  if (hipLift != null && hipLift > EARLY_EXTENSION_LIFT) {
    cards.push({
      id: 'early-extension',
      title: 'Hips stood up through the strike',
      threshold: EARLY_EXTENSION_LIFT,
      measured: round2(hipLift),
      why: 'Estimated. The hips rose between address and the strike. The handle often jumps and the face opens.',
      drill: 'Brush the inside of the trail thigh through the strike and keep the belt height quiet.',
      estimated: true,
    });
  }
  const head = measure.head.impact.lateral;
  if (head != null && Math.abs(head) > HEAD_DRIFT_BODIES) {
    cards.push({
      id: 'head-drift',
      title: 'Head slid off the ball',
      threshold: HEAD_DRIFT_BODIES,
      measured: round2(head),
      why: 'Estimated. The head slid along the target line by the strike. The low point moves with it.',
      drill: 'Set a club across the hat brim and make half swings without the brim leaving the shaft.',
      estimated: true,
    });
  }
  return cards.slice(0, 3);
}
