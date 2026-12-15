import { beforeEach, describe, expect, it } from 'vitest';
import { emptySnapshot, parseSnapshot, serializeSnapshot } from '../src/device/snapshot';
import { parseRoundIdentity } from '../src/round-revision';
import { safeSavedRead } from '../src/safe-saved-read';
import { shareHighCedarsRound } from '../src/round-bridge';
import { adviceMode, type RoundAdvicePolicy } from '@coopr/engine';
import { readDevice, resetDeviceForTests } from '../src/device-store';
import { saveAuburnOpen, clearAuburnOpen } from '../src/auburn-round';
import { saveHighCedarsOpen, clearHighCedarsOpen } from '../src/cedars-round';
import { saveCourseOpen, clearCourseOpen } from '../src/course-round';

const restricted: RoundAdvicePolicy = { mode: 'distance_only', competitive: true, confirmed: true };
const practice: RoundAdvicePolicy = { mode: 'practice', competitive: false, confirmed: true };
const strokes = Array.from({ length: 18 }, () => null);
beforeEach(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k),
  } });
  resetDeviceForTests();
});
describe('round policy storage and migration', () => {
  it('reads old saves unchanged, preserves policy, and refuses malformed fields instead of dropping them', () => {
    const old = emptySnapshot();
    expect(safeSavedRead(serializeSnapshot(old), parseSnapshot)).toEqual(old);
    const snap = { ...old, highCedarsOpen: { id: 'r', hole: 1, tee: 'white' as const, strokes, advicePolicy: restricted } };
    expect(safeSavedRead(serializeSnapshot(snap), parseSnapshot)?.highCedarsOpen?.advicePolicy).toEqual(restricted);
    expect(() => safeSavedRead(JSON.stringify({ ...snap, highCedarsOpen: { ...snap.highCedarsOpen, advicePolicy: { ...restricted, mode: 'anything' } } }), parseSnapshot)).toThrow();
    expect(parseRoundIdentity({ id: 'r', revision: 1, tee: 'white', advicePolicy: restricted })?.advicePolicy).toEqual(restricted);
  });
  it('keeps the stricter same-round policy across both save copies even when a newer revision has practice', () => {
    const open = { id: 'r', revision: 1, hole: 1, tee: 'white' as const, strokes, advicePolicy: restricted };
    const legacy = { hole: 2, strokes, sharedRound: { id: 'r', revision: 2, tee: 'white' as const, advicePolicy: practice } };
    expect(adviceMode(shareHighCedarsRound(open, legacy)?.advicePolicy)).toBe('distance_only');
    expect(adviceMode(shareHighCedarsRound({ ...open, revision: 3 }, legacy)?.advicePolicy)).toBe('distance_only');
    expect(shareHighCedarsRound(null, { ...legacy, sharedRound: { ...legacy.sharedRound, advicePolicy: restricted } })?.advicePolicy).toEqual(restricted);
  });
  it('does not borrow another round policy', () => {
    const open = { id: 'new', revision: 1, hole: 1, tee: 'white' as const, strokes, advicePolicy: practice };
    const legacy = { hole: 2, strokes, sharedRound: { id: 'old', revision: 99, tee: 'white' as const, advicePolicy: restricted } };
    expect(shareHighCedarsRound(open, legacy)?.advicePolicy).toEqual(practice);
  });
  it('preserves policy through score-only saves, reload, and clears it only with its course round', () => {
    saveAuburnOpen({ hole: 1, tee: 'white', strokes, advicePolicy: restricted });
    saveHighCedarsOpen({ id: 'hc', hole: 1, tee: 'white', strokes, advicePolicy: restricted });
    saveCourseOpen('generic', { hole: 1, strokes, advicePolicy: restricted });
    saveAuburnOpen({ hole: 2, tee: 'gold', strokes, advicePolicy: practice });
    saveHighCedarsOpen({ id: 'hc', hole: 2, tee: 'red', strokes, advicePolicy: practice });
    saveCourseOpen('generic', { hole: 2, strokes });
    resetDeviceForTests();
    const snap = readDevice();
    for (const open of [snap.auburnOpen, snap.highCedarsOpen, snap.courseOpen?.generic]) expect(adviceMode(open?.advicePolicy)).toBe('distance_only');
    clearAuburnOpen();
    expect(readDevice().auburnOpen).toBeNull();
    expect(readDevice().highCedarsOpen?.advicePolicy).toEqual(restricted);
    clearHighCedarsOpen(); clearCourseOpen('generic');
    saveHighCedarsOpen({ id: 'new', hole: 1, tee: 'white', strokes, advicePolicy: practice });
    expect(readDevice().highCedarsOpen?.advicePolicy).toEqual(practice);
  });
});
