import { ageAllowed, caddieLine, rememberSwing, roastLine, type SwingMemory } from './caddie';
import { flawCards } from './flaws';
import { measureSwing, type SwingMeasure } from './measure';
import { detectPhases } from './phases';
import { toBodySpace, type FrameSize, type SwingHand } from './space';
import type { FlawCard } from './flaws';
import type { PoseFrame } from './types';

export interface AnalyzeOptions {
  /** Pixel size of the upright frame. Required for a fair read of 0–1 joints. */
  size?: FrameSize | null;
  /** Lead side. Left mirrors the image so the same cuts apply. Defaults to right. */
  hand?: SwingHand | null;
}

export interface SwingReport {
  ok: boolean;
  reason: string | null;
  estimated: true;
  measure: SwingMeasure | null;
  cards: FlawCard[];
  caddie: string | null;
  roast: string | null;
}

export function analyzeSwing(frames: readonly PoseFrame[], options?: AnalyzeOptions): SwingReport {
  const space = toBodySpace(frames, { size: options?.size, hand: options?.hand });
  const phases = detectPhases(space);
  if (!phases.ok) {
    return { ok: false, reason: phases.reason, estimated: true, measure: null, cards: [], caddie: null, roast: null };
  }
  const measure = measureSwing(space, phases.marks);
  if (measure.refused.length > 0) {
    return { ok: false, reason: measure.refused[0] ?? 'Not enough confidence.', estimated: true, measure, cards: [], caddie: null, roast: null };
  }
  const cards = flawCards(measure);
  return {
    ok: true,
    reason: null,
    estimated: true,
    measure,
    cards,
    caddie: caddieLine(measure, cards),
    roast: roastLine(cards),
  };
}

export function saveTendencies(report: SwingReport, at: string): SwingMemory | null {
  if (!report.ok || !report.measure) return null;
  return rememberSwing(report.cards, report.measure, at);
}

export { ageAllowed };
