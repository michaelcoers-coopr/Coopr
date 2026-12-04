import type { PlayLine, PlayLineId } from './lines';
import { playTitle } from './lines';

/**
 * Green plays are the card distance. Tee plays exist only on par 4 and par 5,
 * between 35% and 62% of that distance, so the shot is a tee shot that still
 * leaves an approach and does not run past the green. No mapped line means
 * no target.
 */
export function playOnLine(input: {
  par: number;
  role: 'green' | 'tee';
  lineYards: number | null;
  greenYards: number | null;
  targetYards: number;
}): boolean {
  const line = input.lineYards;
  const green = input.greenYards;
  if (line == null || green == null || !(line > 0) || !(green > 0)) return false;
  if (!(input.targetYards > 0) || input.targetYards > green) return false;
  if (input.role === 'green') return Math.abs(input.targetYards - green) <= Math.max(8, green * 0.04);
  if (input.par <= 3) return false;
  const minCarry = Math.max(120, green * 0.35);
  const maxCarry = green * 0.62;
  const remaining = green - input.targetYards;
  return input.targetYards >= minCarry && input.targetYards <= maxCarry && input.targetYards <= line && remaining >= green * 0.28;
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
  notice: 'Insufficient data' | null;
}

function toView(line: PlayLine): CaddiePlayView {
  return {
    id: line.id,
    title: playTitle(line.id),
    carryYards: line.carryYards,
    carryLabel: line.carryLabel,
    reason: line.reason,
    hazard: line.hazard,
    playsLikeYards: line.playsLikeYards,
  };
}

export function presentCaddie(lines: readonly PlayLine[], input: { par: number; lineYards: number | null; greenYards: number | null }): CaddieView {
  const green = lines.filter((line) => line.id === 'balanced' && playOnLine({ ...input, role: 'green', targetYards: line.carryYards }));
  const tee = lines.filter((line) => line.id !== 'balanced' && playOnLine({ ...input, role: 'tee', targetYards: line.carryYards }));
  if (input.par <= 3) {
    return { plays: green.map(toView), notice: green.length === 0 ? 'Insufficient data' : null };
  }
  if (tee.length === 0) return { plays: [], notice: 'Insufficient data' };
  return { plays: tee.map(toView), notice: null };
}
