import type { HighCedarsTee } from '@coopr/course';

export interface SharedRound {
  hole: number;
  tee: HighCedarsTee;
  strokes: Array<number | null>;
  /** Stable for the life of the round so a second finish does not archive a copy. */
  id?: string;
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
  return { hole: open?.hole ?? play.hole, tee: open?.tee ?? 'white', strokes, id: open?.id ?? `high-cedars-${Date.now()}` };
}

export interface CedarsSyncPlan {
  save: SharedRound | null;
  strokeIndexes: number[];
  setHole: number | null;
}

/** A finish with no recorded strokes is not a round. */
export function shouldArchiveRound(strokes: readonly (number | null)[]): boolean {
  return strokes.some((value) => value != null);
}

/** What the hole screen may write. Already-matching state writes nothing, so the effect can run again safely. */
export function planCedarsSync(input: {
  ready: boolean;
  done: boolean;
  holeNumber: number;
  tee: HighCedarsTee;
  strokes: readonly (number | null)[];
  holes: readonly (number | null)[];
  currentHole: number;
  open: SharedRound | null;
}): CedarsSyncPlan {
  const none = { save: null, strokeIndexes: [] as number[], setHole: null };
  if (!input.ready || input.done) return none;
  const strokeIndexes: number[] = [];
  input.strokes.forEach((value, index) => {
    if ((input.holes[index] ?? null) !== value) strokeIndexes.push(index);
  });
  const setHole = input.currentHole === input.holeNumber ? null : input.holeNumber;
  const hasScore = input.strokes.some((value) => value != null);
  const same = input.open != null
    && input.open.hole === input.holeNumber
    && input.open.tee === input.tee
    && input.open.strokes.every((value, index) => value === (input.strokes[index] ?? null));
  const save = !same && (hasScore || input.open != null)
    ? { hole: input.holeNumber, tee: input.tee, strokes: input.strokes.map((value) => value ?? null), id: input.open?.id ?? `high-cedars-${Date.now()}` }
    : null;
  return { save, strokeIndexes, setHole };
}
