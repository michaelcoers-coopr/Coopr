import type { PlayLine, PlayLineId } from './lines';
import { playTitle } from './lines';

/**
 * A shown play has to sit on the mapped line: not before the first eighth of
 * that line, and not past the card distance to the green. A missing line or
 * green is not a target.
 */
export function playOnLine(input: { lineYards: number | null; greenYards: number | null; targetYards: number }): boolean {
  const line = input.lineYards;
  const green = input.greenYards;
  if (line == null || green == null || !(line > 0) || !(green > 0)) return false;
  if (!(input.targetYards > 0) || input.targetYards > green) return false;
  return input.targetYards >= line / 8;
}

export interface CaddiePlayView {
  id: PlayLineId;
  title: string;
  carryYards: number;
  carryLabel: 'Card' | 'Estimated';
  reason: string;
  hazard: string | null;
  playsLikeYards: number | null;
}

export interface CaddieView {
  plays: CaddiePlayView[];
  /** Set when no play survives the line check. */
  notice: 'Insufficient data' | null;
}

export function presentCaddie(lines: readonly PlayLine[], input: { lineYards: number | null; greenYards: number | null }): CaddieView {
  const plays = lines.flatMap((line) => {
    if (!playOnLine({ lineYards: input.lineYards, greenYards: input.greenYards, targetYards: line.carryYards })) return [];
    return [{
      id: line.id,
      title: playTitle(line.id),
      carryYards: line.carryYards,
      carryLabel: line.carryLabel,
      reason: line.reason,
      hazard: line.hazard,
      playsLikeYards: line.playsLikeYards,
    }];
  });
  return { plays, notice: plays.length === 0 ? 'Insufficient data' : null };
}
