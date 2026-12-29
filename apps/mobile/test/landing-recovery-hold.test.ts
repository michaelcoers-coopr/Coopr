import './secure-store-mock';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { previewTrackManCsv } from '@coopr/engine';
import { landingMeasurementsDetached } from '../src/round-save-io';
import { landingMeasurementsDetached as nativeDetached } from '../src/round-save-io.native';
import { parseRoundSave, ROUND_KEY, type RoundSave } from '../src/round-save';
import { safeSavedRead, safeSavedWrite } from '../src/safe-saved-read';
import { reviewSimulator } from '../src/simulator-review';
import { readRoundSync, roundReadFailed, writeRound } from '../src/round-save-io';
import { protectedRecord } from '../src/protected-record.native';
import { readRound as readNative, roundReadFailed as nativeReadFailed, writeRound as writeNative } from '../src/round-save-io.native';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
const nativeDb = { current: null as unknown as import('node:sqlite').DatabaseSync };
vi.mock('expo-sqlite', () => ({ openDatabaseSync: () => ({
  execSync: (sql: string) => nativeDb.current.exec(sql),
  getFirstSync: (sql: string, key?: string) => nativeDb.current.prepare(sql).get(...(key ? [key] : [])) ?? null,
  getAllSync: (sql: string) => nativeDb.current.prepare(sql).all(),
  runSync: (sql: string, ...values: string[]) => nativeDb.current.prepare(sql).run(...values),
}) }));

const header = 'Club,Carry [yd],Total [yd],Carry Side (+right) [yd],Intended Carry [yd],Shot';
const measured = (club: string, start: number) => reviewSimulator(previewTrackManCsv([
  header,
  ...Array.from({ length: 10 }, (_, i) => [club, 138 + i % 5, 160, 4 + 2 * (i % 2), 140, start + i].join(',')),
].join('\n')).shots, [], []).shots.map(s => ({ ...s, swingMode: 'stock' as const }));

const blank = (holes: Array<number | null> = [4, null]) => parseRoundSave(JSON.stringify({
  version: 1, unit: 'yd', holes: [...holes, ...Array(18 - holes.length).fill(null)], currentHole: 2,
}))!;

function batchA() { return measured('Mint', 1); }
function batchB() { return measured('Oak', 11); }

type Harness = {
  name: string;
  read: () => Promise<RoundSave | null>;
  write: (save: RoundSave) => Promise<boolean>;
  failed: () => boolean;
  primary: () => string | null;
  shadow: () => string | null;
  setPrimary: (raw: string | null) => void;
  setShadow: (raw: string) => void;
  batches: () => string[];
  failNextPrimary: () => void;
};

function webHarness(values: Map<string, string>, failPrimary: { on: boolean }): Harness {
  return {
    name: 'web',
    read: async () => readRoundSync(),
    write: writeRound,
    failed: roundReadFailed,
    primary: () => values.get(ROUND_KEY) ?? null,
    shadow: () => null,
    setPrimary: raw => { if (raw == null) values.delete(ROUND_KEY); else values.set(ROUND_KEY, raw); },
    setShadow: raw => { values.set('coopr.round.shadow.v1', raw); },
    batches: () => [...values.keys()].filter(k => k.startsWith('coopr.landing.v1.')),
    failNextPrimary: () => { failPrimary.on = true; },
  };
}

function nativeHarness(): Harness {
  const old = () => protectedRecord('round', {
    get() {
      const row = nativeDb.current.prepare('SELECT json FROM round_save WHERE id = 1').get() as { json: string } | undefined;
      return row?.json ?? null;
    },
    set(json: string) {
      nativeDb.current.prepare('INSERT INTO round_save (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json').run(json);
    },
  }, text => { safeSavedRead(text, parseRoundSave); });
  return {
    name: 'native',
    read: readNative,
    write: writeNative,
    failed: nativeReadFailed,
    primary: () => old().get(),
    shadow: () => null,
    setPrimary: raw => {
      if (raw == null) nativeDb.current.prepare('DELETE FROM round_save WHERE id = 1').run();
      else old().set(raw);
    },
    setShadow: raw => {
      nativeDb.current.exec('CREATE TABLE IF NOT EXISTS round_shadow (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL)');
      nativeDb.current.prepare('INSERT INTO round_shadow (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json').run(raw);
    },
    batches: () => (nativeDb.current.prepare('SELECT batch FROM landing_v1').all() as { batch: string }[]).map(r => r.batch),
    failNextPrimary: () => {
      nativeDb.current.exec("CREATE TRIGGER refuse_round BEFORE INSERT ON round_save BEGIN SELECT RAISE(ABORT, 'write refused'); END");
    },
  };
}

async function olderWrite(h: Harness, snapshot: RoundSave) {
  h.setPrimary(safeSavedWrite(snapshot, parseRoundSave));
}

for (const kind of ['web', 'native'] as const) {
  describe(kind + ' landing recovery hold', () => {
    let values: Map<string, string>;
    let failPrimary: { on: boolean };
    let h: Harness;

    beforeEach(async () => {
      if (kind === 'web') {
        values = new Map();
        failPrimary = { on: false };
        vi.stubGlobal('localStorage', {
          getItem: (key: string) => values.get(key) ?? null,
          setItem: (key: string, value: string) => {
            if (failPrimary.on && key === ROUND_KEY) { failPrimary.on = false; throw Error('primary refused'); }
            values.set(key, value);
          },
          removeItem: (key: string) => { values.delete(key); },
          key: (index: number) => [...values.keys()][index] ?? null,
          get length() { return values.size; },
        });
        h = webHarness(values, failPrimary);
        await h.read();
      } else {
        nativeDb.current = new DatabaseSync(':memory:');
        h = nativeHarness();
        await h.read();
      }
    });
    afterEach(() => {
      if (kind === 'web') vi.unstubAllGlobals();
      else nativeDb.current.close();
    });

    it('1 does not drop a later landing batch or copy a stale primary over the saved copy', async () => {
      const first = { ...blank([4, null]), localShots: batchA() };
      expect(await h.write(first)).toBe(true);
      const olderWire = h.primary()!;
      const kept = (await h.read())!.localShots;
      const extra = reviewSimulator(previewTrackManCsv([
        header,
        ...Array.from({ length: 10 }, (_, i) => ['Oak', 150 + i % 5, 170, 3 + (i % 2), 152, 20 + i].join(',')),
      ].join('\n')).shots, [], kept).shots.map(s => ({ ...s, swingMode: 'stock' as const }));
      const later = { ...blank([4, 6]), localShots: [...kept, ...extra] };
      expect(extra).toHaveLength(10);
      expect(await h.write(later)).toBe(true);
      const batchesBefore = h.batches();
      h.setPrimary(olderWire);
      const back = await h.read();
      expect(h.batches()).toEqual(batchesBefore);
      expect(batchesBefore.length).toBe(2);
      expect(h.primary()).toBe(olderWire);
      expect(back?.holes[1]).toBeNull();
      expect(back?.localShots).toHaveLength(10);
      expect(kind === 'web' ? landingMeasurementsDetached() : nativeDetached()).toBe(true);
    });

    it('2 opens and saves a healthy round when the shadow copy is corrupt', async () => {
      const current = { ...blank([4, 5]), localShots: batchA() };
      expect(await h.write(current)).toBe(true);
      h.setShadow('{broken');
      const back = await h.read();
      expect(h.failed()).toBe(false);
      expect(back?.holes.slice(0, 2)).toEqual([4, 5]);
      expect(back?.localShots).toHaveLength(10);
      expect(await h.write({ ...back!, holes: [4, 5, 3, ...Array(15).fill(null)] })).toBe(true);
      expect((await h.read())?.holes[2]).toBe(3);
    });

    it('3 leaves a removed round, deleted shots, and an unrelated round as the primary wrote them', async () => {
      const current = { ...blank([4, 5]), localShots: batchA() };
      expect(await h.write(current)).toBe(true);
      h.setPrimary(null);
      expect(await h.read()).toBeNull();
      expect(h.primary()).toBeNull();

      expect(await h.write(current)).toBe(true);
      const opened = parseRoundSave(h.primary()!)!;
      opened.localShots = [];
      h.setPrimary(safeSavedWrite(opened, parseRoundSave));
      const afterDelete = await h.read();
      expect(afterDelete?.localShots).toEqual([]);
      expect(afterDelete?.holes.slice(0, 2)).toEqual([4, 5]);

      const other = blank([7, 7, 7]);
      h.setPrimary(safeSavedWrite(other, parseRoundSave));
      const replaced = await h.read();
      expect(replaced?.holes.slice(0, 3)).toEqual([7, 7, 7]);
      expect(replaced?.localShots).toEqual([]);
    });

    it('4 keeps a hole 3 score entered by the older copy', async () => {
      expect(await h.write(blank([4, null]))).toBe(true);
      const older = parseRoundSave(h.primary()!)!;
      expect(await h.write({ ...blank([4, 6]), localShots: batchA() })).toBe(true);
      await olderWrite(h, { ...older, holes: [4, null, 3, ...Array(15).fill(null)] });
      const back = await h.read();
      expect(back?.holes[2]).toBe(3);
      expect(parseRoundSave(h.primary()!)!.holes[2]).toBe(3);
    });

    it('5 keeps an interrupted later batch available and does not rewrite the saved copy without it', async () => {
      const first = { ...blank([4, 5]), localShots: batchA() };
      expect(await h.write(first)).toBe(true);
      h.failNextPrimary();
      const kept = (await h.read())!.localShots;
      const extra = reviewSimulator(previewTrackManCsv([
        header,
        ...Array.from({ length: 10 }, (_, i) => ['Oak', 150 + i % 5, 170, 3 + (i % 2), 152, 20 + i].join(',')),
      ].join('\n')).shots, [], kept).shots.map(s => ({ ...s, swingMode: 'stock' as const }));
      expect(await h.write({ ...blank([4, 6]), localShots: [...kept, ...extra] })).toBe(false);
      const batches = h.batches();
      expect(batches.length).toBeGreaterThan(1);
      const back = await h.read();
      expect(back?.holes[1]).toBe(5);
      expect(back?.localShots).toHaveLength(10);
      expect(h.batches()).toEqual(batches);
      expect(kind === 'web' ? landingMeasurementsDetached() : nativeDetached()).toBe(true);
    });

    it('6 does not turn a failed save into a later successful read', async () => {
      expect(await h.write(blank([4, 5]))).toBe(true);
      h.failNextPrimary();
      expect(await h.write({ ...blank([4, 6]), localShots: batchA() })).toBe(false);
      const back = await h.read();
      expect(back?.holes[1]).toBe(5);
      expect(back?.localShots ?? []).toHaveLength(0);
      expect(parseRoundSave(h.primary()!)!.holes[1]).toBe(5);
    });
  });
}
