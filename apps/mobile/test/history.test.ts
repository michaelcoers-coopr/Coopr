import { expect, it } from 'vitest';
import type { StoredRound } from '../src/analysis/from-round';
import { newestFirst, scorecardNines, scorecardSummary } from '../src/home/history';

function hole(number: number, strokes: number | null, par: number | null = 4) {
  return { number, strokes, par, yards: null, putts: null, penalties: null, strokeIndex: null };
}
function round(id: string, holes: StoredRound['holes'] = []): StoredRound {
  return { id, holes, courseName: 'Test', playedOn: '2026-12-14' };
}

it('opens recent finished cards first without changing archive order', () => {
  const archive = [round('first'), round('open'), round('last')];
  expect(newestFirst(archive)).toEqual([archive[2], archive[0]]);
  expect(archive.map((r) => r.id)).toEqual(['first', 'open', 'last']);
});

it('counts only the par for scored holes and never treats a missing score as zero', () => {
  expect(scorecardSummary([hole(1, null)])).toEqual({ count: 0, gross: null, par: null, versus: null });
  expect(scorecardSummary([hole(1, null, 5), hole(2, 3)])).toEqual({ count: 1, gross: 3, par: 4, versus: -1 });
  expect(scorecardSummary([hole(1, 6, null), hole(2, 3)])).toEqual({
    count: 2,
    gross: 9,
    par: null,
    versus: null,
  });
});

it('splits sparse cards by hole number, preserves zero penalties and missing putts', () => {
  const card = round('a', [{ ...hole(18, 4), penalties: 0 }, hole(9, null), hole(10, 5)]);
  const nines = scorecardNines(card);
  expect(nines).toMatchObject([
    { title: 'Front 9', count: 0, gross: null, versus: null },
    {
      title: 'Back 9',
      count: 2,
      gross: 9,
      versus: 1,
      rows: [{ number: 10 }, { number: 18, penalties: 0, putts: null }],
    },
  ]);
  expect(card.holes[0]?.number).toBe(18);
  expect(scorecardNines(round('b', [hole(11, 3)]))[0]?.title).toBe('Back 9');
  expect(scorecardNines(round('blank'))).toEqual([]);
});

it('stops at the same 18 holes as the Home trend', () => {
  const card = round(
    'a',
    Array.from({ length: 19 }, (_, i) => hole(i + 1, 4)),
  );
  expect(scorecardNines(card).map((n) => n.gross)).toEqual([36, 36]);
});
