import type { Recap } from '../../hole/recap';

export type ScoreReactionPool =
  | 'hole_in_one'
  | 'eagle'
  | 'birdie'
  | 'par'
  | 'bogey'
  | 'double_plus'
  | 'blowup'
  | 'streak_hot'
  | 'streak_bogey';

export interface ScoreReaction {
  pool: ScoreReactionPool;
  hole: number;
  par: number;
  strokes: number;
}

/** Reactions fire only after a hole score is entered. A blank hole stays silent. */
export function scoreReaction(card: Recap | null | undefined, hole: number): ScoreReaction | null {
  if (!card) return null;
  const row = card.rows.find((item) => item.number === hole);
  if (!row || row.strokes == null) return null;
  const strokes = row.strokes;
  const par = row.par;
  const delta = strokes - par;
  let pool: ScoreReactionPool;
  if (strokes === 1) pool = 'hole_in_one';
  else if (delta <= -2) pool = 'eagle';
  else if (delta === -1) pool = 'birdie';
  else if (delta === 0) pool = 'par';
  else if (delta === 1) pool = 'bogey';
  else if (delta === 2) pool = 'double_plus';
  else pool = 'blowup';

  const scored = card.rows.filter((item) => item.strokes != null && item.number <= hole);
  const lastThree = scored.slice(-3);
  if (
    lastThree.length === 3 &&
    lastThree.every((item) => item.strokes != null && item.strokes - item.par <= 0)
  ) {
    pool = 'streak_hot';
  } else if (
    lastThree.length === 3 &&
    lastThree.every((item) => item.strokes != null && item.strokes - item.par >= 1)
  ) {
    pool = 'streak_bogey';
  }
  return { pool, hole, par, strokes };
}

export function reactionAllowed(scored: boolean, strokes: number | null | undefined): boolean {
  return scored && strokes != null;
}
