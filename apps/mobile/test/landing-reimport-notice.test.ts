import './secure-store-mock';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { previewTrackManCsv } from '@coopr/engine';
import { LANDING_DETACHED, LANDING_MISSING } from '../src/landing-storage';
import { parseRoundSave, ROUND_KEY } from '../src/round-save';
import { safeSavedRead, safeSavedWrite } from '../src/safe-saved-read';
import { reviewSimulator } from '../src/simulator-review';
import { landingNotice, readRoundSync, writeRound } from '../src/round-save-io';
import { landingNotice as nativeNotice, readRound as readNative, writeRound as writeNative } from '../src/round-save-io.native';
import { protectedRecord } from '../src/protected-record.native';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
const nativeDb = { current: null as unknown as import('node:sqlite').DatabaseSync };
vi.mock('expo-sqlite', () => ({ openDatabaseSync: () => ({
  execSync: (sql: string) => nativeDb.current.exec(sql),
  getFirstSync: (sql: string, key?: string) => nativeDb.current.prepare(sql).get(...(key ? [key] : [])) ?? null,
  getAllSync: (sql: string) => nativeDb.current.prepare(sql).all(),
  runSync: (sql: string, ...values: string[]) => nativeDb.current.prepare(sql).run(...values),
}) }));

const header = 'Club,Carry [yd],Total [yd],Carry Side (+right) [yd],Intended Carry [yd],Shot';
const mint = Array.from({ length: 10 }, (_, i) => ['Mint', 138 + i % 5, 160, 4 + 2 * (i % 2), 140, i + 1].join(','));
const oak = Array.from({ length: 10 }, (_, i) => ['Oak', 150 + i % 5, 170, 3, 152, 20 + i].join(','));
const shotsOf = (lines: string[], history: ReturnType<typeof measured> = []) =>
  reviewSimulator(previewTrackManCsv([header, ...lines].join('\n')).shots, [], history).shots.map(s => ({ ...s, swingMode: 'stock' as const }));
function measured(lines = mint) { return shotsOf(lines); }
const scored = (localShots: ReturnType<typeof measured> = []) => parseRoundSave(JSON.stringify({
  version: 1, unit: 'yd', holes: [4, 5, ...Array(16).fill(null)], currentHole: 2, localShots,
}))!;

type Api = {
  write: (save: ReturnType<typeof scored>) => Promise<boolean>;
  read: () => Promise<ReturnType<typeof scored> | null>;
  notice: () => string | null;
  detach: () => void;
  batches: () => string[];
  corruptUnreferenced: () => void;
  corruptReferenced: () => void;
  dropReferenced: () => void;
};

function webApi(values: Map<string, string>): Api {
  return {
    write: writeRound,
    read: async () => readRoundSync(),
    notice: landingNotice,
    detach: () => { values.set(ROUND_KEY, safeSavedWrite(scored(), parseRoundSave)); },
    batches: () => [...values.keys()].filter(k => k.startsWith('coopr.landing.v1.')),
    corruptUnreferenced: () => { values.set('coopr.landing.v1.leftover', '{broken'); },
    corruptReferenced: () => {
      const key = [...values.keys()].find(k => k.startsWith('coopr.landing.v1.'))!;
      values.set(key, '{broken');
    },
    dropReferenced: () => {
      const key = [...values.keys()].find(k => k.startsWith('coopr.landing.v1.'))!;
      values.delete(key);
    },
  };
}

function nativeApi(): Api {
  const roundIo = () => protectedRecord('round', {
    get: () => (nativeDb.current.prepare('SELECT json FROM round_save WHERE id = 1').get() as { json: string } | undefined)?.json ?? null,
    set: json => { nativeDb.current.prepare('INSERT INTO round_save (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json').run(json); },
  }, text => { safeSavedRead(text, parseRoundSave); });
  return {
    write: writeNative,
    read: async () => readNative(),
    notice: nativeNotice,
    detach: () => { roundIo().set(safeSavedWrite(scored(), parseRoundSave)); },
    batches: () => (nativeDb.current.prepare('SELECT batch FROM landing_v1').all() as { batch: string }[]).map(r => r.batch),
    corruptUnreferenced: () => { nativeDb.current.prepare('INSERT INTO landing_v1 (batch, json) VALUES (?, ?)').run('leftover', '{broken'); },
    corruptReferenced: () => { nativeDb.current.prepare('UPDATE landing_v1 SET json = ?').run('{broken'); },
    dropReferenced: () => { nativeDb.current.prepare('DELETE FROM landing_v1').run(); },
  };
}

for (const kind of ['web', 'native'] as const) {
  describe(kind + ' reimport notice', () => {
    let values: Map<string, string>;
    let api: Api;
    beforeEach(async () => {
      if (kind === 'web') {
        values = new Map();
        vi.stubGlobal('localStorage', {
          getItem: (key: string) => values.get(key) ?? null,
          setItem: (key: string, value: string) => { values.set(key, value); },
          removeItem: (key: string) => { values.delete(key); },
          key: (index: number) => [...values.keys()][index] ?? null,
          get length() { return values.size; },
        });
        api = webApi(values);
        await api.read();
      } else {
        nativeDb.current = new DatabaseSync(':memory:');
        api = nativeApi();
        await api.read();
      }
    });
    afterEach(() => {
      if (kind === 'web') vi.unstubAllGlobals();
      else nativeDb.current.close();
    });

    async function detachAfterSave() {
      expect(await api.write(scored(measured()))).toBe(true);
      const leftover = api.batches();
      api.detach();
      const detached = await api.read();
      expect(detached?.localShots).toEqual([]);
      expect(api.notice()).toBe(LANDING_DETACHED);
      return leftover;
    }

    it('clears the detached message after reimporting the same file and keeps the leftover batch', async () => {
      const leftover = await detachAfterSave();
      expect(await api.write(scored(measured()))).toBe(true);
      const back = await api.read();
      expect(back?.localShots).toHaveLength(10);
      expect(back?.localShots.every(s => s.carryLanding)).toBe(true);
      expect(api.notice()).toBeNull();
      expect(api.batches()).toEqual(expect.arrayContaining(leftover));
    });

    it('keeps the detached message after reimporting a different file', async () => {
      await detachAfterSave();
      expect(await api.write(scored(measured(oak)))).toBe(true);
      expect((await api.read())?.localShots.every(s => s.carryLanding)).toBe(true);
      expect(api.notice()).toBe(LANDING_DETACHED);
    });

    it('keeps the detached message when the reimport covers only part of the leftover batch', async () => {
      await detachAfterSave();
      expect(await api.write(scored(measured(mint.slice(0, 5))))).toBe(true);
      expect((await api.read())?.localShots).toHaveLength(5);
      expect(api.notice()).toBe(LANDING_DETACHED);
    });

    it('does not treat two different shots with the same id as the same measurement', async () => {
      await detachAfterSave();
      const other = [{ ...measured(oak)[0]!, id: 'sim-measured-1' }];
      expect(await api.write(scored(other))).toBe(true);
      const back = await api.read();
      expect(back?.localShots).toHaveLength(1);
      expect(back?.localShots[0]?.carryLanding).toBeTruthy();
      expect(api.notice()).toBe(LANDING_DETACHED);
    });

    it('does not call an unreferenced corrupt batch missing when every pair is present', async () => {
      expect(await api.write(scored(measured()))).toBe(true);
      api.corruptUnreferenced();
      const back = await api.read();
      expect(back?.localShots.every(s => s.carryLanding)).toBe(true);
      expect(api.notice()).toBeNull();
    });

    it('says measurements could not be found when a referenced batch is corrupt', async () => {
      expect(await api.write(scored(measured()))).toBe(true);
      api.corruptReferenced();
      const back = await api.read();
      expect(back?.holes.slice(0, 2)).toEqual([4, 5]);
      expect(back?.localShots).toHaveLength(10);
      expect(api.notice()).toBe(LANDING_MISSING);
    });

    it('says measurements could not be found when a referenced batch is missing', async () => {
      expect(await api.write(scored(measured()))).toBe(true);
      api.dropReferenced();
      const back = await api.read();
      expect(back?.localShots).toHaveLength(10);
      expect(api.notice()).toBe(LANDING_MISSING);
    });
  });
}
