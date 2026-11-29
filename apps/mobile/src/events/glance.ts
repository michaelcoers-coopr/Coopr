import type { BoardRow, PublicEvent } from './types';
import { startLabel } from './starts';

export interface CartGlance {
  eventName: string;
  stamp: string;
  team: string;
  start: string;
  gross: number | null;
  toPar: string;
  rank: string;
  thru: number;
  boardLabel: string;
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
  return {
    eventName: event.name,
    stamp,
    team: group?.name ?? 'Your team',
    start: startLabel(group?.startingHole ?? row?.startingHole ?? null, group?.startWave ?? row?.startWave ?? null),
    gross: row && row.thru > 0 ? row.gross : null,
    toPar: formatGlancePar(row?.toPar ?? null),
    rank: row?.rank == null ? '—' : String(row.rank),
    thru: row?.thru ?? 0,
    boardLabel: 'Leaderboard',
  };
}
