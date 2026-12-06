import { describe, expect, it } from 'vitest';
import { emptySnapshot, parseSnapshot, serializeSnapshot } from '../src/device/snapshot';
import { planCedarsSync, shareHighCedarsRound } from '../src/round-bridge';
const blanks = () => Array<number | null>(18).fill(null);
const identity = { id: 'cedars-current', revision: 20, tee: 'blue' as const };
const open = { ...identity, hole: 1, strokes: [5, ...blanks().slice(1)], putts: [0, 2, ...blanks().slice(2)], penalties: [null, 0, ...blanks().slice(2)] };
describe('optional High Cedars stats across shared round copies', () => {
  it.each([true, false])('migrates unversioned legacy stats with scored=%s without turning zero into unknown', (scored) => {
    const result = shareHighCedarsRound(null, { hole: 1, strokes: scored ? open.strokes : blanks(), putts: open.putts, penalties: open.penalties });
    expect(result?.putts).toEqual(open.putts);
    expect(result?.penalties).toEqual(open.penalties);
    expect(result?.id).toMatch(/^high-cedars-/);
  });
  it('round-trips explicit zero and unknown independently in the existing snapshot version', () => {
    const result = parseSnapshot(serializeSnapshot({ ...emptySnapshot(), highCedarsOpen: open })).highCedarsOpen!;
    expect(result.putts).toEqual(open.putts);
    expect(result.penalties).toEqual(open.penalties);
  });
  it('recovers newer legacy stats after a device-write failure, including intentional unknown', () => {
    const result = shareHighCedarsRound(open, { hole: 2, strokes: open.strokes, putts: [null, 0, ...blanks().slice(2)], penalties: blanks(), sharedRound: { ...identity, revision: 21 } })!;
    expect(result.putts?.slice(0, 3)).toEqual([null, 0, null]);
    expect(result.penalties).toEqual(blanks());
  });
  it('keeps newer device stats after a legacy-write failure', () => {
    const result = shareHighCedarsRound(open, { hole: 1, strokes: open.strokes, putts: blanks(), penalties: blanks(), sharedRound: { ...identity, revision: 19 } })!;
    expect(result.putts).toEqual(open.putts);
    expect(result.penalties).toEqual(open.penalties);
  });
  it('never borrows optional stats from a different round identity', () => {
    const result = shareHighCedarsRound(open, { hole: 1, strokes: open.strokes, putts: [9, ...blanks().slice(1)], sharedRound: { ...identity, id: 'unrelated', revision: 100 } })!;
    expect(result.putts).toEqual(open.putts);
  });
  it('preserves optional stats when the dedicated screen changes score or hole', () => {
    const plan = planCedarsSync({ ready: true, done: false, holeNumber: 18, tee: 'blue', strokes: [4, ...blanks().slice(1)], holes: open.strokes, currentHole: 1, open });
    expect(plan.save?.putts).toEqual(open.putts);
    expect(plan.save?.penalties).toEqual(open.penalties);
    expect(plan.save?.strokes[0]).toBe(4);
  });
  it('backfills a pre-stats device copy only from its matching legacy identity', () => {
    const old = { ...identity, hole: 1, strokes: open.strokes };
    expect(shareHighCedarsRound(old, { hole: 1, strokes: old.strokes, putts: open.putts, sharedRound: identity })?.putts).toEqual(open.putts);
    expect(shareHighCedarsRound(old, { hole: 1, strokes: old.strokes, putts: open.putts, sharedRound: { ...identity, id: 'other' } })?.putts).toBeUndefined();
  });
});
