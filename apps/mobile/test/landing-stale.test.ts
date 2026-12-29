import './secure-store-mock';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { previewTrackManCsv } from '@coopr/engine';
import { storedShots, toEngine } from '../src/analysis/from-round';
import { analyze } from '@coopr/analysis';
import { ROUND_SHADOW } from '../src/landing-storage';
import { parseRoundSave, ROUND_KEY, type RoundSave } from '../src/round-save';
import { safeSavedRead, safeSavedWrite } from '../src/safe-saved-read';
import { reviewSimulator } from '../src/simulator-review';
import { readRoundSync, writeRound } from '../src/round-save-io';
import { protectedRecord } from '../src/protected-record.native';
import { readRound as readNative, writeRound as writeNative } from '../src/round-save-io.native';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
const nativeDb = { current: null as unknown as import('node:sqlite').DatabaseSync };
vi.mock('expo-sqlite', () => ({ openDatabaseSync: () => ({
  execSync: (sql: string) => nativeDb.current.exec(sql),
  getFirstSync: (sql: string, key?: string) => nativeDb.current.prepare(sql).get(...(key ? [key] : [])) ?? null,
  runSync: (sql: string, ...values: string[]) => nativeDb.current.prepare(sql).run(...values),
}) }));

const header = 'Club,Carry [yd],Total [yd],Carry Side (+right) [yd],Intended Carry [yd],Shot';
const measured = () => reviewSimulator(previewTrackManCsv([
  header,
  ...Array.from({ length: 10 }, (_, i) => ['Mint', 138 + i % 5, 160, 4 + 2 * (i % 2), 140, i + 1].join(',')),
].join('\n')).shots, [], []).shots.map(s => ({ ...s, swingMode: 'stock' }));

const blank = (hole1: number | null, hole2: number | null = null) => parseRoundSave(JSON.stringify({
  version: 1, unit: 'yd', holes: [hole1, hole2, ...Array(16).fill(null)], currentHole: 2,
}))!;

function dispersionOf(save: RoundSave | null) {
  return analyze(toEngine([], storedShots(save?.localShots ?? []))).dispersion;
}

describe('web stale older writer', () => {
  let values: Map<string, string>;
  beforeEach(() => {
    values = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
    });
    readRoundSync();
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('recovers newer scores and landing pairs after an already-open older writer replaces the primary', async () => {
    const base = blank(4);
    expect(await writeRound(base)).toBe(true);
    const stale = readRoundSync()!;
    const current = { ...base, holes: [4, 5, ...Array(16).fill(null)], localShots: measured() };
    expect(await writeRound(current)).toBe(true);
    expect(await writeRound(stale)).toBe(false);
    const committed = values.get(ROUND_KEY);
    // Build 13 validates the live bytes, then writes the snapshot it already held.
    safeSavedRead(values.get(ROUND_KEY) ?? null, parseRoundSave);
    values.set(ROUND_KEY, safeSavedWrite(stale, parseRoundSave));
    expect(values.get(ROUND_KEY)).not.toBe(committed);
    const recovered = readRoundSync()!;
    expect(recovered.holes.slice(0, 2)).toEqual([4, 5]);
    expect(recovered.localShots).toEqual(current.localShots);
    expect(dispersionOf(recovered)).toMatchObject({ n: 10, status: 'ready' });
    expect(values.get(ROUND_KEY)).toBe(values.get(ROUND_SHADOW));
    expect(parseRoundSave(values.get(ROUND_KEY)!)!.localShots.every(s => s.id.startsWith('sim-pair-v1-'))).toBe(true);
    expect(values.get(ROUND_KEY)).not.toContain('carryLanding');
  });

  it('keeps a score edit made by an older writer that loaded the newer primary', async () => {
    const current = { ...blank(4, 5), localShots: measured() };
    expect(await writeRound(current)).toBe(true);
    const opened = parseRoundSave(values.get(ROUND_KEY)!)!;
    opened.holes[2] = 3;
    values.set(ROUND_KEY, safeSavedWrite(opened, parseRoundSave));
    const back = readRoundSync()!;
    expect(back.holes.slice(0, 3)).toEqual([4, 5, 3]);
    expect(back.localShots).toEqual(current.localShots);
    expect(dispersionOf(back).status).toBe('ready');
  });

  it('does not invent landing data for a Build 13 record or treat total as carry', async () => {
    const legacy = parseRoundSave(JSON.stringify({
      version: 1, unit: 'yd', holes: [4, ...Array(17).fill(null)], currentHole: 1,
      localShots: [{
        id: 'legacy-1', clubId: 'mint', clubLabel: 'Mint', environment: 'simulator', swingMode: 'stock',
        carry: null, total: 168, lateralMiss: 'none', origin: 'csv', sourceApp: 'Simulator', capturedOn: null,
      }],
    }))!;
    values.set(ROUND_KEY, JSON.stringify(legacy));
    const loaded = readRoundSync()!;
    expect(loaded.localShots[0]).toMatchObject({ carry: null, total: 168 });
    expect(loaded.localShots[0]).not.toHaveProperty('carryLanding');
    expect(toEngine([], storedShots(loaded.localShots)).shots[0]).toMatchObject({
      carryYds: null, totalYds: 168, lateralYds: null, longitudinalYds: null,
    });
    expect(dispersionOf(loaded).status).toBe('not_collected');
  });

  it('does not attach an unreferenced batch after a stale overwrite with no shadow', async () => {
    const current = { ...blank(4, 5), localShots: measured() };
    expect(await writeRound(current)).toBe(true);
    const batchKey = [...values.keys()].find(k => k.startsWith('coopr.landing.v1.'))!;
    values.delete(ROUND_SHADOW);
    values.set(ROUND_KEY, safeSavedWrite(blank(4), parseRoundSave));
    const after = readRoundSync()!;
    expect(after.holes[1]).toBeNull();
    expect(after.localShots).toEqual([]);
    expect(values.get(batchKey)).toBeTruthy();
    expect(dispersionOf(after).status).toBe('not_collected');
  });
});

describe('native stale older writer', () => {
  beforeEach(async () => {
    nativeDb.current = new DatabaseSync(':memory:');
    await readNative();
  });
  afterEach(() => { nativeDb.current.close(); });

  function oldWriter() {
    return protectedRecord('round', {
      get() {
        const row = nativeDb.current.prepare('SELECT json FROM round_save WHERE id = 1').get() as { json: string } | undefined;
        return row?.json ?? null;
      },
      set(json: string) {
        nativeDb.current.prepare('INSERT INTO round_save (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json').run(json);
      },
    }, text => { safeSavedRead(text, parseRoundSave); });
  }

  it('recovers newer scores and landing pairs after an already-open older writer replaces the primary', async () => {
    const base = blank(4);
    expect(await writeNative(base)).toBe(true);
    const stale = (await readNative())!;
    const current = { ...base, holes: [4, 5, ...Array(16).fill(null)], localShots: measured() };
    expect(await writeNative(current)).toBe(true);
    expect(await writeNative(stale)).toBe(false);
    oldWriter().set(safeSavedWrite(stale, parseRoundSave));
    const recovered = (await readNative())!;
    expect(recovered.holes.slice(0, 2)).toEqual([4, 5]);
    expect(recovered.localShots).toEqual(current.localShots);
    expect(dispersionOf(recovered)).toMatchObject({ n: 10, status: 'ready' });
    const primary = parseRoundSave(oldWriter().get())!;
    expect(primary.holes.slice(0, 2)).toEqual([4, 5]);
    expect(primary.localShots).toHaveLength(10);
    expect(primary.localShots.every(s => s.id.startsWith('sim-pair-v1-') && !s.carryLanding)).toBe(true);
  });
});
