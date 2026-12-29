import { carryLandingOf, type ImportedSimShot } from '@coopr/engine';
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
// Compare normalized measurements (including conversion noise), not row order,
// cosmetic CSV formatting or local IDs allocated by a previous import.
const precision = (n: number | null) => n == null ? null : Math.round(n * 1e8);
type Reading = Pick<LocalShot, 'clubId' | 'carry' | 'total' | 'lateralMiss' | 'carryLanding'>;
function keys(s: Reading) {
  const pair = carryLandingOf(s.carry, s.carryLanding);
  const coarse = JSON.stringify([s.clubId, precision(s.carry), s.lateralMiss]);
  const exact = pair ? JSON.stringify([coarse, precision(pair.sideYds), precision(pair.intendedCarryYds)]) : coarse;
  return { coarse, exact, paired: !!pair, total: precision(s.total) };
}

// If a total is absent from either file it cannot disprove a match.
class HistoryIndex {
  private totals = new Map<string, Set<number | null>>();
  add(key: string, total: number | null) {
    const set = this.totals.get(key) ?? new Set<number | null>();
    set.add(total);
    this.totals.set(key, set);
  }
  matches(key: string, total: number | null) {
    const set = this.totals.get(key);
    return !!set && (total == null || set.has(null) || set.has(total));
  }
}

/** Require a single unambiguous club match. Preserve bench status and never overwrite equipment. */
export function reviewSimulator(
  rows: readonly ImportedSimShot[],
  bag: readonly PlayingClub[],
  history: readonly LocalShot[],
  confirmDistinct = false,
) {
  const clubs = [...bag];
  const shots: LocalShot[] = [];
  // Reserve every known match for the whole batch. A coarse row can never
  // consume a precise match. Multiplicity across sessions is not provenance.
  const exactHistory = new HistoryIndex(), coarseHistory = new HistoryIndex(), legacy = new HistoryIndex();
  const ids = new Set(history.map((s) => s.id));
  for (const s of history) {
    if (s.environment !== 'simulator') continue;
    const k = keys(s);
    exactHistory.add(k.exact, k.total);
    coarseHistory.add(k.coarse, k.total);
    if (!k.paired) legacy.add(k.coarse, k.total);
  }
  // Check the entire file before choosing a representative. A blank ordinal
  // cannot displace a numbered swing, regardless of their order in the CSV.
  const numbered = new Set<string>(), unnumbered = new Set<string>();
  const ordinalKey = (r: ImportedSimShot) => JSON.stringify([normalized(r.clubLabel), r.shotNumber]);
  const identity = (r: ImportedSimShot) => keys({ ...r, clubId: normalized(r.clubLabel) }).exact;
  const seenNumbers = new Set<string>(), conflicts = new Set<string>();
  for (const r of rows) {
    if (!r.shotNumber) continue;
    numbered.add(identity(r));
    const number = ordinalKey(r);
    if (seenNumbers.has(number)) conflicts.add(number);
    seenNumbers.add(number);
  }
  let ambiguous = 0;
  let duplicate = 0;
  let sequence = history.length;
  const groups = new Map<string, { club: PlayingClub; carries: number[]; totalOnly: number; added: boolean }>();
  const fail = (error: string) => ({ error, clubs: [...bag], shots: [], duplicate, ambiguous, groups: [] });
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
    const reading = { ...row, clubId: club.id };
    const k = keys(reading);
    const group = identity(row);
    const uncertainRepeat = k.paired && (row.shotNumber
      ? conflicts.has(ordinalKey(row))
      : numbered.has(group) || unnumbered.has(group));
    if (!row.shotNumber) unnumbered.add(group);
    const exact = exactHistory.matches(k.exact, k.total);
    if (exact || legacy.matches(k.coarse, k.total) ||
        (!k.paired && coarseHistory.matches(k.coarse, k.total)) || uncertainRepeat) {
      if (!exact || uncertainRepeat) ambiguous++;
      if (!confirmDistinct) {
        duplicate++;
        continue;
      }
    }
    let id: string;
    do {
      id = (k.paired ? 'sim-measured-' : 'sim-') + ++sequence;
    } while (ids.has(id));
    const carryLanding = carryLandingOf(row.carry, row.carryLanding);
    shots.push({
      ...(carryLanding && { carryLanding }),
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
    ambiguous,
    groups: [...groups.values()],
  };
}
