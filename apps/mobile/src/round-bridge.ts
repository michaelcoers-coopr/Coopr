import { stricterAdvicePolicy, type RoundAdvicePolicy } from '@coopr/engine';
import { validRoundRevision, type RoundIdentity } from './round-revision';
import type { HighCedarsTee } from '@coopr/course';

export interface SharedRound {
  advicePolicy?: RoundAdvicePolicy;
  putts?: Array<number | null>;
  penalties?: Array<number | null>;
  hole: number;
  tee: HighCedarsTee;
  strokes: Array<number | null>;
  /** Stable for the life of the round so a second finish does not archive a copy. */
  id?: string;
  revision?: number;
}

/**
 * Versioned copies preserve intentional blanks and recover whichever write
 * succeeded most recently for the same round. Old unversioned saves retain
 * the historical adoption merge until their next edit.
 */
export function shareHighCedarsRound(
  open: SharedRound | null,
  play: { hole: number; strokes: readonly (number | null)[]; sharedRound?: RoundIdentity; putts?: readonly (number | null)[]; penalties?: readonly (number | null)[] },
): SharedRound | null {
  const legacy = play.sharedRound;
  const playStats = {
    ...(legacy?.advicePolicy ? { advicePolicy: legacy.advicePolicy } : {}),
    ...(play.putts ? { putts: [...play.putts] } : {}),
    ...(play.penalties ? { penalties: [...play.penalties] } : {}),
  };
  // Revisions compare edits only within the same round. A different legacy ID
  // cannot replace the current device round, even if its counter is larger.
  if (open?.id && legacy && open.id !== legacy.id) return { ...open, strokes: [...open.strokes] };
  if (legacy && (!open || !validRoundRevision(open.revision) || legacy.revision > open.revision)) {
    return { ...playStats, hole: play.hole, tee: legacy.tee, strokes: [...play.strokes], id: legacy.id, revision: legacy.revision, ...(stricterAdvicePolicy(open?.advicePolicy, legacy.advicePolicy) ? { advicePolicy: stricterAdvicePolicy(open?.advicePolicy, legacy.advicePolicy) } : {}) };
  }
  if (open?.id && validRoundRevision(open.revision)) return {
    ...(legacy?.id === open.id ? playStats : {}), ...open, strokes: [...open.strokes],
    ...(stricterAdvicePolicy(open.advicePolicy, legacy?.id === open.id ? legacy.advicePolicy : undefined) ? { advicePolicy: stricterAdvicePolicy(open.advicePolicy, legacy?.id === open.id ? legacy.advicePolicy : undefined) } : {}),
  };
  const openHas = open?.strokes.some((value) => value != null) ?? false;
  const playHas = play.strokes.some((value) => value != null);
  const hasStats = [open?.putts, open?.penalties, play.putts, play.penalties].some((counts) => counts?.some((value) => value != null));
  if (!openHas && !playHas && !hasStats && !open?.advicePolicy && !legacy?.advicePolicy) return null;
  const kept = open?.strokes ?? [];
  const strokes = Array.from({ length: 18 }, (_, index) => kept[index] ?? play.strokes[index] ?? null);
  return { ...playStats, ...(open?.advicePolicy ? { advicePolicy: open.advicePolicy } : {}), ...(open?.putts ? { putts: [...open.putts] } : {}), ...(open?.penalties ? { penalties: [...open.penalties] } : {}), hole: open?.hole ?? play.hole, tee: open?.tee ?? 'white', strokes, id: open?.id ?? `high-cedars-${Date.now()}` };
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
    ? { ...input.open, hole: input.holeNumber, tee: input.tee, strokes: input.strokes.map((value) => value ?? null), id: input.open?.id ?? `high-cedars-${Date.now()}` }
    : null;
  return { save, strokeIndexes, setHole };
}
