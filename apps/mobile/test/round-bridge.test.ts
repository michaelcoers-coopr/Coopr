import { describe, expect, it } from 'vitest';
import { calendarDate } from '@coopr/games';
import type { StoredRound } from '../src/analysis/from-round';
import { appendCompletedRound, emptySnapshot } from '../src/device/snapshot';
import { planCedarsSync, shareHighCedarsRound, shouldArchiveRound } from '../src/round-bridge';

const blank = Array.from({ length: 18 }, () => null as number | null);

describe('one High Cedars round', () => {
  it('does not invent a round when neither screen has a score', () => {
    expect(shareHighCedarsRound(null, { hole: 1, strokes: blank })).toBeNull();
  });

  it('migrates an unidentified legacy round by keeping its scores and filling missing entries', () => {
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

describe('identified High Cedars resume', () => {
  it('preserves an intentional Undo blank even if the legacy record still has a score', () => {
    const open = { hole: 1, tee: 'blue' as const, strokes: blank, id: 'existing-round', revision: 2 };
    const resumed = shareHighCedarsRound(open, { hole: 18, strokes: [5, ...blank.slice(1)] });
    expect(resumed).toEqual(open);
    expect(resumed?.strokes).not.toBe(open.strokes);
  });

  it('keeps identified full-tools edits and skips without filling from stale legacy values', () => {
    const open = { hole: 8, tee: 'red' as const, strokes: blank.map((v, i) => i === 6 ? 7 : v), id: 'tools-round', revision: 2 };
    expect(shareHighCedarsRound(open, { hole: 3, strokes: blank.map((v, i) => i === 0 ? 4 : v) })).toEqual(open);
  });
});

describe('cedars sync', () => {
  const blank = Array.from({ length: 18 }, () => null as number | null);

  it('writes nothing once the store already matches, even if the store object is new', () => {
    const strokes = blank.map((value, index) => (index === 0 ? 4 : value));
    const open = { hole: 2, tee: 'white' as const, strokes, id: 'round-1' };
    const once = planCedarsSync({ ready: true, done: false, holeNumber: 2, tee: 'white', strokes, holes: strokes, currentHole: 2, open });
    expect(once).toEqual({ save: null, strokeIndexes: [], setHole: null });
    const again = planCedarsSync({ ready: true, done: false, holeNumber: 2, tee: 'white', strokes, holes: strokes, currentHole: 2, open });
    expect(again.save).toBeNull();
  });

  it('does not seed a new round from a finished one', () => {
    expect(shareHighCedarsRound(null, { hole: 18, strokes: blank })).toBeNull();
    const plan = planCedarsSync({ ready: true, done: true, holeNumber: 18, tee: 'white', strokes: blank.map((value, index) => (index === 17 ? 5 : value)), holes: blank, currentHole: 1, open: null });
    expect(plan.save).toBeNull();
  });

  it('does not archive a finish with no scores', () => {
    expect(shouldArchiveRound(blank)).toBe(false);
    expect(shouldArchiveRound(blank.map((value, index) => (index === 0 ? 4 : value)))).toBe(true);
  });

  it('archives one round when the same finish id is stored twice', () => {
    const round: StoredRound = {
      id: 'round-a',
      playedOn: '2026-10-24',
      courseName: 'High Cedars',
      holes: [{ number: 18, par: 5, yards: 514, strokeIndex: 1, strokes: 5, putts: null, penalties: null, fairway: null, gir: null }],
    };
    const once = appendCompletedRound(emptySnapshot(), round);
    const twice = appendCompletedRound(once, round);
    expect(twice.rounds.map((item) => item.id)).toEqual(['round-a']);
  });
});

describe('round date', () => {
  it('uses the local calendar day, not the UTC date', () => {
    expect(calendarDate(new Date('2026-10-25T04:41:00.000Z'), 'America/Los_Angeles')).toBe('2026-10-24');
    expect(calendarDate(new Date('2026-10-25T04:41:00.000Z'), 'UTC')).toBe('2026-10-25');
  });
});
