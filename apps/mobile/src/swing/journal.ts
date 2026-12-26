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

function median(values: number[]) {
  const sorted = values.slice().sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.floor(sorted.length / 2)]!) / 2;
}

export function plan(current: Entry, entries: Entry[]) {
  const others = entries.filter((e) => current.club && e.club === current.club && e.id !== current.id);
  const best = others.find((e) => e.favorite);
  const recent = others.slice(0, 5);
  const personal = best || recent.length >= 3;
  const ratio = tempo(current);
  const goal = best ? tempo(best) : personal ? median(recent.map(tempo)) : 3;
  const delta = ratio - goal;
  const label = best ? 'your best swing' : personal ? 'your recent rhythm' : 'the 3 to 1 practice reference';
  const reference = best
    ? 'your chosen best'
    : personal
      ? 'the median of your last ' + recent.length + ' saved swings'
      : 'the full-swing practice guide';
  const club = current.club || 'the same club';
  const readings = others.flatMap((e) => (e.carry === null ? [] : [e.carry])).slice(0, 5);
  const carryNote =
    current.carry !== null && readings.length >= 3
      ? 'Your linked shot carried ' +
        current.carry +
        ' yd. Your last ' +
        readings.length +
        ' linked carries with this club had a median of ' +
        median(readings).toFixed(1) +
        ' yd.'
      : null;
  const near = Math.abs(delta) <= 0.3;
  const cue =
    'Your ' +
    (current.club ? current.club + ' ' : '') +
    'tempo is ' +
    ratio.toFixed(2) +
    ' to 1. Compare with ' +
    reference +
    ' at ' +
    goal.toFixed(2) +
    ' to 1.';
  const opening = near
    ? 'Match the same rhythm for 5 slow rehearsals.'
    : 'Make 5 slow rehearsals. Match ' + label + ' at ' + goal.toFixed(2) + ' to 1.';
  const reminder =
    current.carry !== null
      ? 'Record each carry. Compare the middle distance with your linked ' + current.carry + ' yd shot.'
      : 'Note where each ball lands.';
  const focus = near
    ? 'Repeat your rhythm.'
    : delta < 0
      ? 'Try a longer count going back.'
      : 'Try a shorter count going back.';
  const test = near
    ? 'How close are your three ratios?'
    : delta < 0
      ? 'See whether the ratio rises toward ' + goal.toFixed(2) + ' to 1.'
      : 'See whether the ratio falls toward ' + goal.toFixed(2) + ' to 1.';
  return {
    best,
    personal,
    carryNote,
    cue,
    focus,
    drills: [
      opening,
      'Hit 5 shots with ' + club + ' at one target. ' + reminder,
      'Film 3 swings from the same angle. ' + test,
    ],
  };
}

/** Score a three-swing practice set against a reference chosen before that set.
 * A newer favorite cannot change the goal retrospectively. No video is stored. */
export function practiceSet(entries: Entry[], club: string) {
  const swings = entries.filter(e => e.club === club).sort((a, b) => b.id - a.id);
  if (swings.length < 4) return null;
  const recent = swings.slice(0, 3);
  const prior = swings.slice(3);
  const favorite = prior.find(e => e.favorite);
  if (!favorite && prior.length < 3) return null;
  const goal = favorite ? tempo(favorite) : median(prior.slice(0, 5).map(tempo));
  const readings = recent.map(tempo);
  const center = median(readings);
  const hits = readings.filter(value => Math.abs(value - goal) <= 0.3 + 1e-9).length;
  const cue = hits === 3 ? 'Keep that rhythm. Pick a landing spot and repeat.'
    : center < goal - 0.3 ? 'Try a longer count going back.'
    : center > goal + 0.3 ? 'Try a shorter count going back.'
    : 'Repeat the same count from start to impact.';
  return { goal, hits, cue, center, reference: favorite ? 'earlier favorite' : 'earlier median' };
}
