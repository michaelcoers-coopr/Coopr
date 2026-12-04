import { describe, expect, it } from 'vitest';
import { calendarDate } from '@coopr/games';
import { shareHighCedarsRound } from '../src/round-bridge';

const blank = Array.from({ length: 18 }, () => null as number | null);

describe('one High Cedars round', () => {
  it('does not invent a round when neither screen has a score', () => {
    expect(shareHighCedarsRound(null, { hole: 1, strokes: blank })).toBeNull();
  });

  it('keeps the open score and fills a blank from the full tools round', () => {
    const openStrokes = blank.map((value, index) => (index === 6 ? 5 : value));
    const playStrokes = blank.map((value, index) => (index === 0 ? 4 : value));
    const shared = shareHighCedarsRound({ hole: 7, tee: 'blue', strokes: openStrokes }, { hole: 3, strokes: playStrokes });
    expect(shared?.hole).toBe(7);
    expect(shared?.tee).toBe('blue');
    expect(shared?.strokes[6]).toBe(5);
    expect(shared?.strokes[0]).toBe(4);
  });

  it('does not overwrite an open score with a different one', () => {
    const openStrokes = blank.map((value, index) => (index === 6 ? 5 : value));
    const playStrokes = blank.map((value, index) => (index === 6 ? 6 : value));
    const shared = shareHighCedarsRound({ hole: 7, tee: 'white', strokes: openStrokes }, { hole: 7, strokes: playStrokes });
    expect(shared?.strokes[6]).toBe(5);
  });
});

describe('round date', () => {
  it('uses the local calendar day, not the UTC date', () => {
    expect(calendarDate(new Date('2026-10-25T04:41:00.000Z'), 'America/Los_Angeles')).toBe('2026-10-24');
    expect(calendarDate(new Date('2026-10-25T04:41:00.000Z'), 'UTC')).toBe('2026-10-25');
  });
});
