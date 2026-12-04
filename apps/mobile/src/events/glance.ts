import type { BoardRow, PublicEvent } from './types';
import { rankLabel } from './scoring';
import { currentPlayingHole } from './shotgun';
import { startLabel } from './starts';

export interface CartGlance {
  eventName: string;
  stamp: string;
  team: string;
  start: string;
  hole: number;
  /** The card is full. The big line says FINISHED, not the last hole. */
  finished: boolean;
  gross: number | null;
  toPar: string;
  rank: string;
  thru: number;
  boardLabel: string;
}

/** Hole number, yardages, score, and the board button. Header and padding sit above this. */
export function glanceAboveFold(): { id: string; minHeight: number }[] {
  return [
    { id: 'hole', minHeight: 64 },
    { id: 'yards', minHeight: 56 },
    { id: 'scores', minHeight: 72 },
    { id: 'board', minHeight: 56 },
  ];
}

export function formatGlancePar(value: number | null): string {
  if (value == null) return '—';
  if (value === 0) return 'E';
  return value > 0 ? `+${value}` : String(value);
}

export interface LocalCard {
  /** Strokes on this phone. A null hole is left to the cached board. */
  holes: readonly (number | null)[] | null;
  /** The hole the play screen is standing on. */
  currentHole: number | null;
  outbox: readonly { hole: number; strokes: number | null; clientSeq: number }[];
}

/** Cached holes, then this phone's card, then the latest unsent score for each hole. */
export function mergeHoleScores(
  cached: readonly (number | null)[],
  local: readonly (number | null)[] | null,
  outbox: readonly { hole: number; strokes: number | null; clientSeq: number }[],
): (number | null)[] {
  const holes = Array.from({ length: 18 }, (_, index) => cached[index] ?? null);
  if (local) {
    for (let index = 0; index < 18; index += 1) {
      const strokes = local[index];
      if (strokes != null) holes[index] = strokes;
    }
  }
  const pending = [...outbox].sort((a, b) => a.clientSeq - b.clientSeq);
  for (const entry of pending) {
    if (!Number.isInteger(entry.hole) || entry.hole < 1 || entry.hole > 18 || entry.strokes == null) continue;
    holes[entry.hole - 1] = entry.strokes;
  }
  return holes;
}

function scoreLine(holes: readonly (number | null)[], pars: readonly number[]): { thru: number; gross: number; toPar: number | null } {
  let thru = 0;
  let gross = 0;
  let parSum = 0;
  for (let index = 0; index < 18; index += 1) {
    const strokes = holes[index];
    const par = pars[index];
    if (strokes == null || par == null) continue;
    thru += 1;
    gross += strokes;
    parSum += par;
  }
  return { thru, gross, toPar: thru === 0 ? null : gross - parSum };
}

/** One cart screen: the team's card and where they sit. The board is the next tap. */
export function cartGlance(event: PublicEvent, groupId: string | null, stamp: string, local?: LocalCard | null): CartGlance {
  const group = event.groups.find((item) => item.id === groupId) ?? null;
  const row: BoardRow | undefined = event.rows.find((item) => item.groupId === groupId && item.playerId == null) ?? event.rows.find((item) => item.groupId === groupId);
  const startHole = group?.startingHole ?? row?.startingHole ?? null;
  const holes = mergeHoleScores(row?.holes ?? [], local?.holes ?? null, local?.outbox ?? []);
  const finished = holes.every((strokes) => strokes != null);
  const scored = scoreLine(holes, event.pars ?? []);
  const standing = local?.currentHole != null && local.currentHole >= 1 && local.currentHole <= 18 ? local.currentHole : null;
  const hole = finished ? currentPlayingHole(startHole, holes) : standing ?? currentPlayingHole(startHole, holes);
  return {
    eventName: event.name,
    stamp,
    team: group?.name ?? 'Team',
    start: startLabel(startHole, group?.startWave ?? row?.startWave ?? null),
    hole,
    finished,
    gross: scored.thru > 0 ? scored.gross : null,
    toPar: formatGlancePar(scored.toPar),
    rank: rankLabel(row?.rank ?? null, event.rows).replace('–', '—'),
    thru: scored.thru,
    boardLabel: 'Leaderboard',
  };
}
