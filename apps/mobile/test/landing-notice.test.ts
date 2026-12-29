import './secure-store-mock';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { createElement } from 'react';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { previewTrackManCsv } from '@coopr/engine';
import { LANDING_DETACHED, LANDING_MISSING } from '../src/landing-storage';
import { parseRoundSave, ROUND_KEY, type RoundSave } from '../src/round-save';
import { safeSavedRead, safeSavedWrite } from '../src/safe-saved-read';
import { reviewSimulator } from '../src/simulator-review';
import { landingNotice, readRoundSync, writeRound } from '../src/round-save-io';
import { landingNotice as nativeNotice, readRound as readNative, writeRound as writeNative } from '../src/round-save-io.native';
import { LocalStoreProvider, useLocalStore } from '../src/local-store';
import { resetDeviceForTests } from '../src/device-store';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
const nativeDb = { current: null as unknown as import('node:sqlite').DatabaseSync };
vi.mock('expo-sqlite', () => ({ openDatabaseSync: () => ({
  execSync: (sql: string) => nativeDb.current.exec(sql),
  getFirstSync: (sql: string, key?: string) => nativeDb.current.prepare(sql).get(...(key ? [key] : [])) ?? null,
  getAllSync: (sql: string) => nativeDb.current.prepare(sql).all(),
  runSync: (sql: string, ...values: string[]) => nativeDb.current.prepare(sql).run(...values),
}) }));

const header = 'Club,Carry [yd],Total [yd],Carry Side (+right) [yd],Intended Carry [yd],Shot';
const rows = Array.from({ length: 10 }, (_, i) => ['Mint', 138 + i % 5, 160, 4 + 2 * (i % 2), 140, i + 1].join(','));
const measured = () => reviewSimulator(previewTrackManCsv([header, ...rows].join('\n')).shots, [], []).shots
  .map(s => ({ ...s, swingMode: 'stock' as const }));
const round = (shots = measured()) => parseRoundSave(JSON.stringify({
  version: 1, unit: 'yd', holes: [4, 5, ...Array(16).fill(null)], currentHole: 2, localShots: shots,
}))!;

function webStore(values: Map<string, string>, failPrimary = { on: false }) {
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (failPrimary.on && key === ROUND_KEY) { failPrimary.on = false; throw Error('primary refused'); }
      values.set(key, value);
    },
    removeItem: (key: string) => { values.delete(key); },
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() { return values.size; },
  };
}

describe('web landing notice', () => {
  let values: Map<string, string>;
  let failPrimary: { on: boolean };
  beforeEach(() => {
    values = new Map();
    failPrimary = { on: false };
    vi.stubGlobal('localStorage', webStore(values, failPrimary));
    readRoundSync();
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('says measurements could not be found when a referenced batch is missing, and still opens scores and shots', async () => {
    expect(await writeRound(round())).toBe(true);
    const batch = [...values.keys()].find(k => k.startsWith('coopr.landing.v1.'))!;
    values.delete(batch);
    const back = readRoundSync()!;
    expect(back.holes.slice(0, 2)).toEqual([4, 5]);
    expect(back.localShots).toHaveLength(10);
    expect(back.localShots.every(s => !s.carryLanding)).toBe(true);
    expect(landingNotice()).toBe(LANDING_MISSING);
    expect(landingNotice()).not.toBe(LANDING_DETACHED);
  });

  it('shows the detached message when references are stripped and the shots remain', async () => {
    expect(await writeRound(round())).toBe(true);
    const wire = parseRoundSave(values.get(ROUND_KEY)!)!;
    wire.localShots = wire.localShots.map(s => ({ ...s, id: s.id.split(':').at(-1)! }));
    values.set(ROUND_KEY, safeSavedWrite(wire, parseRoundSave));
    const back = readRoundSync()!;
    expect(back.localShots).toHaveLength(10);
    expect(back.localShots.every(s => !s.carryLanding && !s.id.startsWith('sim-pair-v1-'))).toBe(true);
    expect(landingNotice()).toBe(LANDING_DETACHED);
  });

  it('shows no message on a healthy round', async () => {
    expect(await writeRound(round())).toBe(true);
    expect(readRoundSync()?.localShots.every(s => s.carryLanding)).toBe(true);
    expect(landingNotice()).toBeNull();
  });

  it('removes only the batch created by a failed save', async () => {
    expect(await writeRound(round())).toBe(true);
    const kept = [...values.keys()].filter(k => k.startsWith('coopr.landing.v1.'));
    failPrimary.on = true;
    const extra = reviewSimulator(previewTrackManCsv([
      header,
      ...Array.from({ length: 10 }, (_, i) => ['Oak', 150 + i % 5, 170, 3, 152, 20 + i].join(',')),
    ].join('\n')).shots, [], readRoundSync()!.localShots).shots.map(s => ({ ...s, swingMode: 'stock' as const }));
    expect(await writeRound({ ...round(), localShots: [...readRoundSync()!.localShots, ...extra] })).toBe(false);
    expect([...values.keys()].filter(k => k.startsWith('coopr.landing.v1.'))).toEqual(kept);
    expect(readRoundSync()?.localShots).toHaveLength(10);
  });

  it('keeps the new batch when one confirming read after a landed write is stale', async () => {
    expect(await writeRound(round())).toBe(true);
    const before = values.get(ROUND_KEY)!;
    let stale = false;
    vi.stubGlobal('localStorage', {
      ...webStore(values),
      getItem: (key: string) => {
        if (stale && key === ROUND_KEY) { stale = false; return before; }
        return values.get(key) ?? null;
      },
      setItem: (key: string, value: string) => {
        values.set(key, value);
        if (key === ROUND_KEY) { stale = true; throw Error('reported failure'); }
      },
    });
    const extra = reviewSimulator(previewTrackManCsv([
      header,
      ...Array.from({ length: 10 }, (_, i) => ['Oak', 150 + i % 5, 170, 3, 152, 20 + i].join(',')),
    ].join('\n')).shots, [], readRoundSync()!.localShots).shots.map(s => ({ ...s, swingMode: 'stock' as const }));
    const current = readRoundSync()!;
    expect(await writeRound({ ...current, localShots: [...current.localShots, ...extra] })).toBe(false);
    expect([...values.keys()].filter(k => k.startsWith('coopr.landing.v1.'))).toHaveLength(2);
    const back = readRoundSync()!;
    expect(back.localShots).toHaveLength(20);
    expect(back.localShots.every(s => s.carryLanding)).toBe(true);
  });
});

describe('native landing notice', () => {
  beforeEach(async () => {
    nativeDb.current = new DatabaseSync(':memory:');
    await readNative();
  });
  afterEach(() => { nativeDb.current.close(); });

  it('says measurements could not be found when a referenced batch is missing, and still opens scores and shots', async () => {
    expect(await writeNative(round())).toBe(true);
    nativeDb.current.prepare('DELETE FROM landing_v1').run();
    const back = (await readNative())!;
    expect(back.holes.slice(0, 2)).toEqual([4, 5]);
    expect(back.localShots).toHaveLength(10);
    expect(back.localShots.every(s => !s.carryLanding)).toBe(true);
    expect(nativeNotice()).toBe(LANDING_MISSING);
  });

  it('shows the detached message when references are stripped and the shots remain', async () => {
    expect(await writeNative(round())).toBe(true);
    const { protectedRecord } = await import('../src/protected-record.native');
    const opened = protectedRecord('round', {
      get: () => (nativeDb.current.prepare('SELECT json FROM round_save WHERE id = 1').get() as { json: string } | undefined)?.json ?? null,
      set: json => { nativeDb.current.prepare('INSERT INTO round_save (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json').run(json); },
    }, text => { safeSavedRead(text, parseRoundSave); });
    const wire = parseRoundSave(opened.get())!;
    wire.localShots = wire.localShots.map(s => ({ ...s, id: s.id.split(':').at(-1)! }));
    opened.set(safeSavedWrite(wire, parseRoundSave));
    const back = (await readNative())!;
    expect(back.localShots.every(s => !s.carryLanding)).toBe(true);
    expect(nativeNotice()).toBe(LANDING_DETACHED);
  });

  it('shows no message on a healthy round', async () => {
    expect(await writeNative(round())).toBe(true);
    expect((await readNative())?.localShots.every(s => s.carryLanding)).toBe(true);
    expect(nativeNotice()).toBeNull();
  });

  it('removes only the batch created by a failed save', async () => {
    expect(await writeNative(round())).toBe(true);
    const kept = nativeDb.current.prepare('SELECT batch FROM landing_v1').all();
    nativeDb.current.exec("CREATE TRIGGER refuse_round BEFORE INSERT ON round_save BEGIN SELECT RAISE(ABORT, 'write refused'); END");
    const current = (await readNative())!;
    const extra = reviewSimulator(previewTrackManCsv([
      header,
      ...Array.from({ length: 10 }, (_, i) => ['Oak', 150 + i % 5, 170, 3, 152, 20 + i].join(',')),
    ].join('\n')).shots, [], current.localShots).shots.map(s => ({ ...s, swingMode: 'stock' as const }));
    expect(await writeNative({ ...current, localShots: [...current.localShots, ...extra] })).toBe(false);
    expect(nativeDb.current.prepare('SELECT batch FROM landing_v1').all()).toEqual(kept);
  });
});

describe('open store landing notice', () => {
  let values: Map<string, string>;
  let store: ReturnType<typeof useLocalStore>;
  let renderer: ReactTestRenderer | undefined;
  function Capture() { store = useLocalStore(); return null; }

  beforeEach(async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    values = new Map();
    vi.stubGlobal('localStorage', webStore(values));
    vi.stubEnv('EXPO_PUBLIC_FOUNDER_TOOLS', '1');
    resetDeviceForTests();
    await act(async () => { renderer = create(createElement(LocalStoreProvider, null, createElement(Capture))); });
  });
  afterEach(async () => {
    if (renderer) await act(async () => renderer!.unmount());
    resetDeviceForTests();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('updates the open notice after a save and clears it when the batch returns', async () => {
    await act(async () => {
      expect(store.saveSimulator(previewTrackManCsv([header, ...rows].join('\n')).shots, true, 'csv')).toBe(10);
    });
    await act(async () => { expect(await store.retryRoundSave()).toBe(true); });
    expect(store.landingNotice).toBeNull();
    const batch = [...values.keys()].find(k => k.startsWith('coopr.landing.v1.'))!;
    const saved = values.get(batch)!;
    values.delete(batch);
    await act(async () => { store.setStrokes(1, 4); await store.retryRoundSave(); });
    expect(store.landingNotice).toBe(LANDING_MISSING);
    values.set(batch, saved);
    await act(async () => { store.setStrokes(2, 5); expect(await store.retryRoundSave()).toBe(true); });
    expect(store.landingNotice).toBeNull();
  });
});

