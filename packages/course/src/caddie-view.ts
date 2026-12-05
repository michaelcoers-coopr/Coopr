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
  /** What is missing, and what still applies. Null when a tee strategy is on the card. */
  notice: string | null;
}

export const CADDIE_DISTANCE_PROMPT = 'Set your distance for club advice.';

/** One line for the dock. A real tee play, or the honest prompt. Never a made-up target. */
export function caddieSummary(view: CaddieView): string {
  const tee = view.plays.find((play) => play.id !== 'balanced');
  if (tee) return `${tee.title} · ${tee.carryYards} ${tee.carryLabel}`;
  if (view.notice) return view.notice;
  return CADDIE_DISTANCE_PROMPT;
}

function strategyGap(_input: { lineYards: number | null; greenYards: number | null }, dropped: readonly PlayLine[]): string {
  const hazard = dropped.map((line) => line.hazard).find((item): item is string => item != null && item.length > 0);
  if (hazard) return `No tee strategy. Hazard: ${hazard}.`;
  return 'No tee strategy. Card distance still applies.';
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
  const card = lines.find((line) => line.id === 'balanced' && line.carryLabel === 'Card' && input.greenYards != null && input.greenYards > 0);
  const primary = card ? { ...toView(card), carryYards: input.greenYards as number, carryLabel: 'Card' as const } : null;
  const offered = lines.filter((line) => line.id !== 'balanced');
  const tee = input.par <= 3 ? [] : offered.filter((line) => playOnLine({ ...input, role: 'tee', targetYards: line.carryYards }));
  const dropped = input.par <= 3 ? [] : offered.filter((line) => !playOnLine({ ...input, role: 'tee', targetYards: line.carryYards }));
  return {
    plays: [...(primary ? [primary] : []), ...tee.map(toView)],
    notice: dropped.length > 0 && tee.length === 0 ? strategyGap(input, dropped) : null,
  };
}
