import { describe, expect, it } from 'vitest';
import { liveScoreSummary, holeCellWidth } from '../src/hole/live-score';
import { markScore, revertScore } from '../src/hole/model';
import { roundRecap } from '../src/hole/recap';

function summary(strokes: (number | null)[]) {
  return liveScoreSummary(roundRecap(Array.from({ length: 18 }, (_, i) => ({
    number: i + 1, par: i === 1 ? 3 : 4, strokes: strokes[i] ?? null,
  }))));
}

describe('in-round scorecard', () => {
  it('distinguishes empty, under, even and over par, ignoring skipped holes', () => {
    expect(summary([])).toMatchObject({ scored: '0/18', gross: '—', relative: '—' });
    expect(summary([null, 2])).toMatchObject({ scored: '1/18', gross: '2', relative: '-1' });
    expect(summary([4, null, 4])).toMatchObject({ scored: '2/18', gross: '8', relative: 'E' });
    expect(summary([4, null, 5]).spoken).toBe('2 of 18 holes scored, gross 9, 1 over par');
    expect(summary(Array(18).fill(4))).toMatchObject({ scored: '18/18', gross: '72', relative: '+1' });
  });
  it('reflects a clear and its undo immediately', () => {
    const cleared = [null, null, 3];
    expect(summary(cleared).gross).toBe('3');
    expect(summary(revertScore(cleared, markScore(2, 4)))).toEqual(summary([null, 4, 3]));
  });
  it.each([320, 375, 390, 430])('fits touch targets within a %i point screen', width => {
    const size = holeCellWidth(width, 1);
    expect(size).toBeGreaterThanOrEqual(56);
    expect(4 * size + 3 * 4 + 24).toBeLessThanOrEqual(width);
    expect(holeCellWidth(width, 2)).toBeGreaterThanOrEqual(96);
  });
});
