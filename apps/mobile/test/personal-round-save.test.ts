import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deviceSaveFailed, hydrateDevice, readDevice, resetDeviceForTests, resetDeviceFromStorage, retryDeviceSave, updateDevice } from '../src/device-store';
import { finishHighCedarsRound, finishPersonalRound } from '../src/personal-round-save';
import { readRoundSync, writeRound } from '../src/round-save-io';
import { parseRoundSave, ROUND_KEY } from '../src/round-save';
import { shareHighCedarsRound, planCedarsSync } from '../src/round-bridge';
import type { StoredRound } from '../src/analysis/from-round';

let fail = false;
let failKey: string | null = null;
let writes: string[] = [];
let values: Map<string, string>;
const strokes = [4, ...Array<number | null>(17).fill(null)];
const completed: StoredRound = { id: 'finished-once', playedOn: '2026-12-04', courseName: 'Test', holes: [{ number: 1, par: 4, yards: 300, strokeIndex: 1, strokes: 5, putts: null, penalties: null, fairway: null, gir: null }] };

beforeEach(() => {
  fail = false;
  failKey = null;
  writes = [];
  values = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (fail || key === failKey) throw new Error('Storage full');
      values.set(key, value);
      writes.push(value);
    },
  });
  resetDeviceForTests();
  hydrateDevice();
  updateDevice((snapshot) => ({ ...snapshot, auburnOpen: { hole: 18, tee: 'white', strokes: [...strokes] }, highCedarsOpen: { hole: 8, tee: 'blue', strokes: [...strokes], id: 'cedars-open' } }));
});

afterEach(() => { resetDeviceForTests(); vi.unstubAllGlobals(); });

describe('personal-round save failure and recovery', () => {
  it.each(['auburn', 'high-cedars'] as const)('keeps %s open on a failed Finish, then archives and clears atomically once', (course) => {
    const key = course === 'auburn' ? 'auburnOpen' : 'highCedarsOpen';
    const other = course === 'auburn' ? 'highCedarsOpen' : 'auburnOpen';
    const previous = readDevice();
    const savedBytes = [...values.values()];
    fail = true;
    expect(finishPersonalRound(course, completed)).toBe(false);
    expect(deviceSaveFailed()).toBe(true);
    expect(readDevice()).toBe(previous);
    expect(readDevice().rounds).toHaveLength(0);
    expect([...values.values()]).toEqual(savedBytes);
    expect(retryDeviceSave()).toBe(false);
    fail = false;
    expect(finishPersonalRound(course, completed)).toBe(true);
    expect(deviceSaveFailed()).toBe(false);
    expect(readDevice()[key]).toBeNull();
    expect(readDevice()[other]).toEqual(previous[other]);
    expect(readDevice().rounds.map((round) => round.id)).toEqual(['finished-once']);
    expect(writes.map((json) => JSON.parse(json)).filter((snapshot) => snapshot.rounds.length > 0).every((snapshot) => snapshot[key] === null)).toBe(true);
    expect(finishPersonalRound(course, completed)).toBe(true);
    resetDeviceFromStorage();
    expect(readDevice().rounds).toHaveLength(1);
    expect(readDevice()[key]).toBeNull();
    expect(readDevice()[other]).toEqual(previous[other]);
  });

  it('keeps the latest score in memory and retries it after a refused autosave', () => {
    fail = true;
    updateDevice((snapshot) => ({ ...snapshot, auburnOpen: { ...snapshot.auburnOpen!, strokes: [7, ...strokes.slice(1)] } }));
    expect(readDevice().auburnOpen!.strokes[0]).toBe(7);
    expect(deviceSaveFailed()).toBe(true);
    fail = false;
    expect(retryDeviceSave()).toBe(true);
    resetDeviceFromStorage();
    expect(readDevice().auburnOpen!.strokes[0]).toBe(7);
    expect(readDevice().highCedarsOpen!.strokes[0]).toBe(4);
  });

  it('reports unavailable browser storage instead of claiming a save', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(retryDeviceSave()).toBe(false);
    expect(deviceSaveFailed()).toBe(true);
    expect(finishPersonalRound('auburn', completed)).toBe(false);
    expect(readDevice().auburnOpen).not.toBeNull();
  });
});

describe('High Cedars coordinated finish', () => {
  it.each(['prepare', 'legacy', 'archive'] as const)('keeps a recoverable round when the %s write fails, then finishes once', async (stage) => {
    const open = { ...readDevice().highCedarsOpen!, id: completed.id, strokes: [9, ...strokes.slice(1)] };
    const legacy = parseRoundSave(JSON.stringify({ version: 1, holes: strokes, currentHole: 8, unit: 'yd' }))!;
    await writeRound(legacy);
    if (stage === 'prepare') fail = true;
    if (stage === 'legacy') failKey = ROUND_KEY;
    const complete = async (commit: () => boolean) => {
      if (!await writeRound({ ...legacy, holes: Array(18).fill(null), currentHole: 1 })) return false;
      if (stage === 'archive') fail = true;
      return commit();
    };
    expect(await finishHighCedarsRound(open, completed, complete)).toBe(false);
    expect(readDevice().rounds).toHaveLength(0);
    expect(readDevice().highCedarsOpen).not.toBeNull();
    fail = false;
    failKey = null;
    resetDeviceFromStorage();
    const saved = readRoundSync()!;
    const reopened = shareHighCedarsRound(readDevice().highCedarsOpen, { hole: saved.currentHole, strokes: saved.holes });
    expect(reopened).not.toBeNull();
    if (stage !== 'prepare') {
      expect(reopened!.id).toBe(completed.id);
      expect(reopened!.strokes[0]).toBe(9);
    }
    const recover = async (commit: () => boolean) => {
      if (!await writeRound({ ...legacy, holes: Array(18).fill(null), currentHole: 1 })) return false;
      return commit();
    };
    expect(await finishHighCedarsRound(open, completed, recover)).toBe(true);
    resetDeviceFromStorage();
    const cleared = readRoundSync()!;
    expect(shareHighCedarsRound(readDevice().highCedarsOpen, { hole: cleared.currentHole, strokes: cleared.holes })).toBeNull();
    expect(readDevice().rounds.map((round) => round.id)).toEqual([completed.id]);
    expect(readDevice().auburnOpen!.strokes).toEqual(strokes);
  });
});

describe('Undo survives a refused legacy autosave', () => {
  it('reloads the authoritative blank rather than restoring an old stroke', async () => {
    const open = { ...readDevice().highCedarsOpen!, hole: 1, id: 'undo-preserved' };
    updateDevice((s) => ({ ...s, highCedarsOpen: open }));
    const legacy = parseRoundSave(JSON.stringify({ version: 1, holes: strokes, currentHole: 1, unit: 'yd' }))!;
    await writeRound(legacy);
    failKey = ROUND_KEY;
    const undone = Array<number | null>(18).fill(null);
    const plan = planCedarsSync({ ready: true, done: false, holeNumber: 1, tee: open.tee, strokes: undone, holes: strokes, currentHole: 1, open });
    updateDevice((s) => ({ ...s, highCedarsOpen: { ...plan.save!, revision: 2 } }));
    expect(await writeRound({ ...legacy, holes: undone })).toBe(false);
    resetDeviceFromStorage();
    const old = readRoundSync()!;
    expect(old.holes[0]).toBe(4);
    const resumed = shareHighCedarsRound(readDevice().highCedarsOpen, { hole: old.currentHole, strokes: old.holes });
    expect(resumed?.strokes).toEqual(undone);
    expect(resumed?.id).toBe('undo-preserved');
    expect(readDevice().auburnOpen!.strokes).toEqual(strokes);
  });
});
