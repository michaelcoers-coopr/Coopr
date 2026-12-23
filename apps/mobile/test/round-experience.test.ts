import { describe, expect, it } from 'vitest';
import { PRACTICE_POLICY, RESTRICTED_POLICY } from '@coopr/engine';
import { emptySnapshot, parseSnapshot } from '../src/device/snapshot';
import { safeSavedRead, safeSavedWrite } from '../src/safe-saved-read';
import { changeNote, characters } from '../src/hole/private-note';
import { roundMoment, roundRecap } from '../src/hole/recap';

const make = () => ({ ...emptySnapshot(), auburnOpen: { id: 'a', hole: 1, tee: 'white' as const,
  strokes: Array(18).fill(null), advicePolicy: PRACTICE_POLICY } });
const moment = (...scores: (number | null)[]) => roundMoment(roundRecap(scores.map((strokes, i) =>
  ({ number: i + 1, par: 4, strokes }))));
describe('Personal rounds', () => {
  it('round trips multiline notes and removes cleared values without changing scores', () => {
    const note = 'Short left\n🏌️‍♀️';
    const snap = changeNote(make(), 'auburnOpen', 1, '', note);
    const back = safeSavedRead(safeSavedWrite(snap, parseSnapshot), parseSnapshot);
    expect(back.auburnOpen?.privateNotes).toEqual({ 1: note });
    expect(back.auburnOpen?.strokes).toEqual(make().auburnOpen.strokes);
    expect(changeNote(back, 'auburnOpen', 1, note, '').auburnOpen?.privateNotes).toEqual({});
    expect(characters('🏌️‍♀️')).toBe(1);
  });
  it('rejects stale, restricted and oversized edits', () => {
    expect(() => changeNote(make(), 'auburnOpen', 2, '', 'x')).toThrow();
    expect(() => changeNote(make(), 'auburnOpen', 1, 'obsolete', 'x')).toThrow();
    expect(() => changeNote(make(), 'auburnOpen', 1, '', 'x'.repeat(501))).toThrow();
    const snap = make();
    snap.auburnOpen.advicePolicy = RESTRICTED_POLICY;
    expect(() => changeNote(snap, 'auburnOpen', 1, '', 'x')).toThrow();
  });
  it('breaks streaks at gaps and breaks ties at the earlier hole', () => {
    expect(moment(4, null, 4, 4)).toBe('2 straight pars · 3–4');
    expect(moment(null, 3, 3)).toBe('Birdie on hole 2');
    expect(moment(null)).toBe('No scores');
    expect(moment(3, 2, null)).toBe('2 under par on hole 2');
  });
});
