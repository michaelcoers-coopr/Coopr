import { describe, expect, it, vi, afterEach } from 'vitest';
import { nextRoundRevision, parseRoundIdentity } from '../src/round-revision';
import { shareHighCedarsRound } from '../src/round-bridge';
import { parseRoundSave } from '../src/round-save';
import { emptySnapshot, parseSnapshot, serializeSnapshot } from '../src/device/snapshot';
const blank = Array<number | null>(18).fill(null);
const identity = { id: 'one-round', revision: 20, tee: 'blue' as const };
const open = { ...identity, hole: 1, strokes: blank };
afterEach(() => vi.restoreAllMocks());
describe('round revisions', () => {
  it('advances past both copies even when the clock moves backwards', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1);
    const next = nextRoundRevision(10, 100);
    expect(next).toBeGreaterThan(100);
    expect(nextRoundRevision(next, 5)).toBeGreaterThan(next);
  });
  it.each([0, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1, '12'])('rejects invalid revision %s', (revision) => {
    expect(parseRoundIdentity({ ...identity, revision })).toBeUndefined();
  });
  it('round-trips metadata in both existing version-1 formats and still reads old saves', () => {
    const base = { version: 1, holes: blank, currentHole: 1, unit: 'yd' };
    expect(parseRoundSave(JSON.stringify(base))?.sharedRound).toBeUndefined();
    expect(parseRoundSave(JSON.stringify({ ...base, sharedRound: identity }))?.sharedRound).toEqual(identity);
    expect(parseSnapshot(serializeSnapshot({ ...emptySnapshot(), highCedarsOpen: open })).highCedarsOpen).toEqual(open);
  });
  it('recovers a newer legacy score when only the device write failed', () => {
    const result = shareHighCedarsRound(open, { hole: 2, strokes: [5, ...blank.slice(1)], sharedRound: { ...identity, revision: 21 } });
    expect(result).toEqual({ ...open, hole: 2, strokes: [5, ...blank.slice(1)], revision: 21 });
  });
  it('recovers a newer legacy Undo blank when only the device write failed', () => {
    expect(shareHighCedarsRound({ ...open, strokes: [5, ...blank.slice(1)] }, { hole: 1, strokes: blank, sharedRound: { ...identity, revision: 21 } })?.strokes).toEqual(blank);
  });
  it('keeps device Undo nulls when legacy is older or equal', () => {
    for (const revision of [19, 20]) expect(shareHighCedarsRound(open, { hole: 1, strokes: [5, ...blank.slice(1)], sharedRound: { ...identity, revision } })?.strokes).toEqual(blank);
  });
  it('never replaces the active round with a different legacy identity', () => {
    expect(shareHighCedarsRound(open, { hole: 18, strokes: [5, ...blank.slice(1)], sharedRound: { ...identity, id: 'old-finished-round', revision: 1000 } })).toEqual(open);
  });
  it('can adopt a legacy-only current round with its tee, position and identity', () => {
    expect(shareHighCedarsRound(null, { hole: 8, strokes: [5, ...blank.slice(1)], sharedRound: identity })).toEqual({ ...open, hole: 8, strokes: [5, ...blank.slice(1)] });
  });
});
