import type { FlawCard } from './flaws';
import type { SwingMeasure } from './measure';

export interface SwingMemory {
  line: string | null;
  flaws: FlawCard['id'][];
  updatedAt: string | null;
}

/** One sentence for the caddie. Only numbers that were measured. */
export function caddieLine(measure: SwingMeasure, cards: readonly FlawCard[]): string | null {
  const parts: string[] = [];
  if (measure.tempoRatio != null && measure.backswingMs != null && measure.downswingMs != null) {
    parts.push(`Estimated tempo ${measure.tempoRatio.toFixed(1)} to 1. Backswing ${Math.round(measure.backswingMs)} ms, downswing ${Math.round(measure.downswingMs)} ms.`);
  }
  for (const card of cards) {
    parts.push(`${card.title} (${card.measured} body heights).`);
  }
  if (parts.length === 0) return null;
  return parts.join(' ');
}

/** Short roast. It quotes the measured cards and nothing else. */
export function roastLine(cards: readonly FlawCard[]): string | null {
  if (cards.length === 0) return null;
  const bits = cards.map((card) => `${card.title.toLowerCase()}, ${card.measured}`);
  return `Estimated. ${bits.join('; ')}.`;
}

export function rememberSwing(cards: readonly FlawCard[], measure: SwingMeasure, at: string): SwingMemory {
  return {
    line: caddieLine(measure, cards),
    flaws: cards.map((card) => card.id),
    updatedAt: at,
  };
}

export function ageAllowed(confirmedThirteenPlus: boolean): boolean {
  return confirmedThirteenPlus === true;
}
