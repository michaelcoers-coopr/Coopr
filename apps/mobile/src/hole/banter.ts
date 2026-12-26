import { bank } from '../../../../packages/caddie-voice/lines';
import type { DeviceSettings, Tone } from '../device/snapshot';
import type { Recap } from './recap';
export type Trigger = keyof typeof bank;
export type RecordBook = NonNullable<DeviceSettings['roundHumor']>[string];
// Mike's sign-off is required before adding any stronger material.
export const allowMildRoast = false;
export function bookFor(settings: DeviceSettings, course: string, id: string): RecordBook {
  const saved = settings.roundHumor?.[course];
  return saved?.id === id ? saved : { id, used: [], plays: {}, picks: {} };
}
export function nextLine(book: RecordBook, tone: Tone, trigger: Trigger, event: string) {
  if (tone === 'Straight') return '';
  const bucket = bank[trigger][tone];
  const existing = book.picks[event];
  if (existing && bucket.includes(existing)) return existing;
  const offset = [...book.id].reduce((a, v) => a + v.charCodeAt(0), 0) % bucket.length;
  return [...bucket.slice(offset), ...bucket.slice(0, offset)].find((x) => !book.used.includes(x)) ?? '';
}
export function scoreTrigger(card: Recap, hole: number, played?: string): Trigger | null {
  const row = card.rows.find((r) => r.number === hole);
  if (!row || row.strokes == null) return null;
  const delta = row.strokes - row.par;
  if (played === 'putts') return 'putts';
  if (played) return delta > 0 ? 'regret' : 'vindicated';
  if (delta < 0) return 'birdie';
  if (!delta) return 'par';
  if (delta >= 2) return 'big';
  if (hole >= 5 && card.rows.slice(hole - 5, hole).every((r) => r.strokes != null && r.strokes > r.par))
    return 'drought';
  return null;
}
export function highlights(card: Recap, book: RecordBook) {
  const scored = card.rows
    .filter((r) => r.strokes != null)
    .sort((a, b) => a.strokes! - a.par - (b.strokes! - b.par));
  const first = scored[0];
  const worst = scored
    .reverse()
    .find((r) => r.strokes! > r.par && book.plays[r.number] && book.plays[r.number] !== 'putts');
  const choice = worst && book.plays[worst.number];
  return {
    best: first
      ? 'Best hole · ' + first.number + ' (' + first.strokes + ' on a par ' + first.par + ')'
      : 'No holes scored',
    worst: worst
      ? 'Rethink hole ' +
        worst.number +
        ' · ' +
        (choice === 'water'
          ? 'going over water'
          : choice === 'tight'
            ? 'driver in a tight spot'
            : 'changing clubs')
      : 'No costly choice logged',
  };
}
