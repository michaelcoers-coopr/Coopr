import { useEffect } from 'react';
import { useSnapshot } from '../golf';
import { updateDevice } from '../device-store';
import { bookFor, nextLine, scoreTrigger, type Trigger, type RecordBook } from './banter';
import type { Recap } from './recap';

export function useBanter(course: string, id: string, hole: number, card?: Recap) {
  const { settings } = useSnapshot();
  const tone = settings.tone ?? 'Needle';
  const book = bookFor(settings, course, id);
  const played = book.plays[hole];
  const scored = card && scoreTrigger(card, hole, played);
  const trigger: Trigger =
    scored ??
    (played === 'water' || played === 'tight' || played === 'putts' ? played : played ? 'override' : 'call');
  const event = [hole, trigger, tone].join('/');
  const line = nextLine(book, tone, trigger, event);
  function change(fn: (entry: RecordBook) => RecordBook) {
    updateDevice((s) => ({
      ...s,
      settings: {
        ...s.settings,
        roundHumor: { ...s.settings.roundHumor, [course]: fn(bookFor(s.settings, course, id)) },
      },
    }));
  }
  useEffect(() => {
    if (!line || book.picks[event] || !course || !id) return;
    change((b) => ({ ...b, used: [...b.used, line], picks: { ...b.picks, [event]: line } }));
  }, [course, id, event, line]);
  return {
    line: course ? line : '',
    played,
    log: (key: string) => change((b) => ({ ...b, plays: { ...b.plays, [hole]: key } })),
  };
}
