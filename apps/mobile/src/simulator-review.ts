import type { ImportedSimShot } from '@coopr/engine';
import type { LocalShot, PlayingClub } from './local-store';

// The preview bag appends equipment details after a middle dot.
const normalized = (name: string) =>
  name
    .split('·')[0]!
    .trim()
    .toLowerCase()
    .replace(/°$/, '')
    .replace(/^(\d)[ -]?iron$/, '$1i')
    .replace(/^aw (\d+)$/, 'aw$1')
    .replace(/\s+/g, ' ');
type Reading = Pick<LocalShot, 'clubId' | 'carry' | 'total' | 'lateralMiss'>;
const key = (s: Reading) => JSON.stringify([s.clubId, s.carry, s.total, s.lateralMiss]);

/** Require a single unambiguous club match. Preserve bench status and never overwrite equipment. */
export function reviewSimulator(
  rows: readonly ImportedSimShot[],
  bag: readonly PlayingClub[],
  history: readonly LocalShot[],
) {
  const clubs = [...bag];
  const shots: LocalShot[] = [];
  const previous = new Map<string, number>();
  const ids = new Set(history.map((s) => s.id));
  for (const s of history)
    if (s.environment === 'simulator') previous.set(key(s), (previous.get(key(s)) ?? 0) + 1);
  let duplicate = 0;
  let sequence = history.length;
  const groups = new Map<string, { club: PlayingClub; carries: number[]; totalOnly: number; added: boolean }>();
  const fail = (error: string) => ({ error, clubs: [...bag], shots: [], duplicate, groups: [] });
  for (const row of rows) {
    const label = row.clubLabel;
    if (!normalized(label)) return fail('Give each club a name before importing.');
    const matches = clubs.filter((c) => normalized(c.label) === normalized(label));
    if (matches.length > 1) return fail('Two clubs share the name ' + label + '. Give them distinct names first.');
    let club = matches[0];
    if (!club) {
      if (clubs.some((c) => c.id === label) || ['__proto__', 'constructor', 'prototype'].includes(label))
        return fail('Rename ' + label + ' before importing.');
      if (clubs.length >= 50) return fail('Split the file or reduce your bag to 50 clubs.');
      club = {
        id: label,
        label,
        slot: clubs.filter((c) => c.slot === 'in_play').length < 14 ? 'in_play' : 'testing',
        note: null,
      };
      clubs.push(club);
    }
    const k = key({ ...row, clubId: club.id });
    const count = previous.get(k) ?? 0;
    if (count) {
      previous.set(k, count - 1);
      duplicate++;
      continue;
    }
    let id: string;
    do {
      id = 'sim-' + ++sequence;
    } while (ids.has(id));
    shots.push({
      id,
      clubId: club.id,
      clubLabel: club.label,
      environment: 'simulator',
      swingMode: 'unknown',
      carry: row.carry,
      total: row.total,
      lateralMiss: row.lateralMiss,
      origin: 'csv',
      sourceApp: 'Simulator',
      capturedOn: null,
    });
    const g = groups.get(club.id) ?? { club, carries: [], totalOnly: 0, added: !bag.includes(club) };
    if (row.carry == null) g.totalOnly++;
    else g.carries.push(row.carry);
    groups.set(club.id, g);
  }
  return {
    error: null,
    clubs: clubs.filter((c) => bag.includes(c) || groups.has(c.id)),
    shots,
    duplicate,
    groups: [...groups.values()],
  };
}
