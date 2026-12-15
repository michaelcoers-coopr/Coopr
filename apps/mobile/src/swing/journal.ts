import type { LocalShot } from '../local-store';
import { measure, type Clip } from './metrics';
import { movement } from './motion';

export type SimCarry = { id: string; club: string; carry: number; source: string; number: number };
export function individualCarries(clubs: { id: string; label: string }[], shots: LocalShot[]): SimCarry[] {
  const unique = new Map(clubs.map((c) => [c.id, c.label]));
  const names = clubs.map((c) => c.label);
  return shots
    .flatMap((s, i) => {
      const club = unique.get(s.clubId);
      if (
        !club ||
        names.indexOf(club) !== names.lastIndexOf(club) ||
        s.environment !== 'simulator' ||
        !s.carry ||
        s.carry <= 0 ||
        s.carry > 500 ||
        s.origin === 'tag'
      )
        return [];
      return [
        {
          id: s.id,
          club,
          carry: s.carry,
          number: i + 1,
          source:
            s.sourceApp === 'TrackMan transcription'
              ? 'TrackMan'
              : s.origin === 'manual'
                ? 'Manual'
                : s.origin === 'photo'
                  ? 'Photo'
                  : 'Simulator',
        },
      ];
    })
    .reverse();
}

export type Entry = {
  id: number;
  club: string;
  back: number;
  down: number;
  sway: number | null;
  lift: number | null;
  head: number | null;
  unit: 'in' | '%';
  match: string | null;
  carry: number | null;
  favorite: boolean;
};
export const tempo = (e: Entry) => e.back / e.down;
export const limit = 100;
export function summary(c: Clip, id: number, shot?: SimCarry): Entry {
  const { back, down } = measure(c);
  const { sway, lift, head, unit } = movement(c, c.marks[2]!);
  const match = shot?.club === c.club ? shot : null;
  return {
    id,
    club: c.club,
    back,
    down,
    sway,
    lift,
    head,
    unit: unit === 'in' ? 'in' : '%',
    carry: match?.carry ?? null,
    match: match?.id ?? null,
    favorite: false,
  };
}

export type Command =
  | { type: 'load' | 'clear' }
  | { type: 'delete' | 'favorite'; id: number }
  | { type: 'save'; entry: Entry };
export type Ledger = (command: Command) => Promise<Entry[] | null>;
export type StorageAdapter = { read: () => string | null; write: (s: string) => void; clear: () => void };

function valid(e: Entry) {
  const text = (v: string) =>
    typeof v === 'string' && v.trim().length > 0 && v.length <= 120 && !/[\u0000-\u001f]/.test(v);
  return (
    e &&
    Number.isSafeInteger(e.id) &&
    e.id > 0 &&
    e.id <= 8640000000000000 &&
    text(e.club) &&
    [e.back, e.down].every((n) => Number.isFinite(n) && n >= 0.05 && n <= 12.05) &&
    [e.sway, e.lift, e.head].every((n) => n === null || Number.isFinite(n)) &&
    (e.unit === 'in' || e.unit === '%') &&
    typeof e.favorite === 'boolean' &&
    ((e.match === null && e.carry === null) ||
      (e.match !== null &&
        text(e.match) &&
        e.carry !== null &&
        Number.isFinite(e.carry) &&
        e.carry > 0 &&
        e.carry <= 500)) &&
    Object.keys(e).length === 11
  );
}

export function transact(storage: StorageAdapter, command: Command, shots: SimCarry[]): Entry[] | null {
  try {
    if (command.type === 'clear') {
      storage.clear();
      return [];
    }
    const raw = storage.read();
    if (raw !== null && raw.length > 100000) return null;
    const entries: Entry[] = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(entries) || entries.length > limit || !entries.every(valid)) return null;
    let next: Entry[];
    switch (command.type) {
      case 'load':
        return entries;
      case 'delete':
        next = entries.filter((e) => e.id !== command.id);
        break;
      case 'favorite': {
        const chosen = entries.find((e) => e.id === command.id);
        if (!chosen) return null;
        next = entries.map((e) =>
          e.club === chosen.club ? { ...e, favorite: e.id === chosen.id && !chosen.favorite } : e,
        );
        break;
      }
      case 'save': {
        const x = command.entry;
        if (!valid(x)) return null;
        const old = entries.find((e) => e.id === x.id);
        if (
          x.match !== null &&
          (!shots.some((s) => s.id === x.match && s.carry === x.carry && s.club === x.club) ||
            entries.some((e) => e.id !== x.id && e.match === x.match))
        )
          return null;
        next = [
          { ...x, favorite: old?.club === x.club && old.favorite },
          ...entries.filter((e) => e.id !== x.id),
        ].sort((a, b) => b.id - a.id);
        if (next.length > limit) return null;
        break;
      }
      default:
        return null;
    }
    if (next.length) storage.write(JSON.stringify(next));
    else storage.clear();
    return next;
  } catch {
    return null;
  }
}

export function plan(current: Entry, entries: Entry[]) {
  const others = entries.filter((e) => e.club === current.club && e.id !== current.id);
  const best = others.find((e) => e.favorite);
  const ratio = tempo(current);
  const goal = best ? tempo(best) : 3;
  const delta = ratio - goal;
  const label = best ? 'your best swing' : 'the 3 to 1 practice reference';
  const carry =
    current.carry !== null
      ? 'Record each carry and compare the middle distance with your matched ' + current.carry + ' yd shot.'
      : 'Note where each ball lands.';
  return {
    best,
    focus:
      Math.abs(delta) <= 0.3
        ? 'Repeat your rhythm.'
        : delta < 0
          ? 'Try a longer count going back.'
          : 'Try a shorter count going back.',
    drills: [
      'Make 5 slow rehearsals. Match ' + label + ' at ' + goal.toFixed(2) + ' to 1.',
      'Hit 5 shots with ' + (current.club || 'the same club') + ' at one target. ' + carry,
      'Film 3 swings from the same angle. Compare the timing at the top and at impact.',
    ],
  };
}
