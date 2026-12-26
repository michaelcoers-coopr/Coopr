import './secure-store-mock';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseRoundSave } from '../src/round-save';
import { readRound, writeRound } from '../src/round-save-io.native';
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
const h = vi.hoisted(() => ({ database: null as unknown as import('node:sqlite').DatabaseSync }));
vi.mock('expo-sqlite', () => ({ openDatabaseSync: () => ({
  execSync: (sql: string) => h.database.exec(sql),
  getFirstSync: (sql: string) => h.database.prepare(sql).get() ?? null,
  runSync: (sql: string, ...values: string[]) => h.database.prepare(sql).run(...values),
}) }));
const savedRound = (strokes: number) => parseRoundSave(JSON.stringify({ version: 1, holes: [strokes, ...Array(17).fill(null)], currentHole: 1, unit: 'yd' }))!;
const raw = () => h.database.prepare('SELECT json FROM round_save WHERE id = 1').get()?.json;
beforeEach(async () => { h.database = new DatabaseSync(':memory:'); await readRound(); });
afterEach(() => { h.database.close(); });
describe('native round replacement using the actual SQLite engine', () => {
  it('preserves the prior bytes when replacement is refused, then retries the latest round', async () => {
    expect(await writeRound(savedRound(5))).toBe(true);
    const original = raw();
    h.database.exec("CREATE TRIGGER refuse_round BEFORE INSERT ON round_save BEGIN SELECT RAISE(ABORT, 'write refused'); END");
    expect(await writeRound(savedRound(8))).toBe(false);
    expect(raw()).toBe(original);
    expect((await readRound())!.holes[0]).toBe(5);
    h.database.exec('DROP TRIGGER refuse_round');
    expect(await writeRound(savedRound(8))).toBe(true);
    expect((await readRound())!.holes[0]).toBe(8);
    expect(h.database.prepare('SELECT count(*) AS count FROM round_save').get()?.count).toBe(1);
  });
  it('keeps queued replacements ordered without creating duplicate rows', async () => {
    const results = await Promise.all([writeRound(savedRound(4)), writeRound(savedRound(6)), writeRound(savedRound(7))]);
    expect(results).toEqual([true, true, true]);
    expect((await readRound())!.holes[0]).toBe(7);
    expect(h.database.prepare('SELECT count(*) AS count FROM round_save').get()?.count).toBe(1);
  });
});
