import type { BoardRow, PublicEvent } from './types';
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

/** One cart screen: the team's card and where they sit. The board is the next tap. */
export function cartGlance(event: PublicEvent, groupId: string | null, stamp: string): CartGlance {
  const group = event.groups.find((item) => item.id === groupId) ?? null;
  const row: BoardRow | undefined = event.rows.find((item) => item.groupId === groupId && item.playerId == null) ?? event.rows.find((item) => item.groupId === groupId);
  const startHole = group?.startingHole ?? row?.startingHole ?? null;
  const holes = row?.holes ?? [];
  const finished = holes.length >= 18 && holes.every((strokes) => strokes != null);
  return {
    eventName: event.name,
    stamp,
    team: group?.name ?? 'Team',
    start: startLabel(startHole, group?.startWave ?? row?.startWave ?? null),
    hole: currentPlayingHole(startHole, holes),
    finished,
    gross: row && row.thru > 0 ? row.gross : null,
    toPar: formatGlancePar(row?.toPar ?? null),
    rank: row?.rank == null ? '—' : String(row.rank),
    thru: row?.thru ?? 0,
    boardLabel: 'Leaderboard',
  };
}
