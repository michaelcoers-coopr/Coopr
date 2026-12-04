import type { HighCedarsTee } from '@coopr/course';

export interface SharedRound {
  hole: number;
  tee: HighCedarsTee;
  strokes: Array<number | null>;
}

/**
 * One High Cedars round for both hole screens. A score already on the open
 * round is kept. A blank is filled from the other screen. Nothing here starts
 * a second saved round.
 */
export function shareHighCedarsRound(
  open: SharedRound | null,
  play: { hole: number; strokes: readonly (number | null)[] },
): SharedRound | null {
  const openHas = open?.strokes.some((value) => value != null) ?? false;
  const playHas = play.strokes.some((value) => value != null);
  if (!openHas && !playHas) return null;
  const kept = open?.strokes ?? [];
  const strokes = Array.from({ length: 18 }, (_, index) => kept[index] ?? play.strokes[index] ?? null);
  return { hole: open?.hole ?? play.hole, tee: open?.tee ?? 'white', strokes };
}
