import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { commitOnAdapter, createMemoryEventAdapter } from '../src/events/adapter';
import { openFileEventStore } from '../src/events/file-store';
import { createEventStore, type EventStore } from '../src/events/store';
import { serveEvent } from '../src/events/serve';
import {
  dismissResetScores, flushEventOutbox, localEventScores, OUTBOX_KEY, outboxNote,
  postMulligan, queueEventScore, resetScoresForReview, saveSession, sessionFromJoin, type StorageLike,
} from '../src/events/client';
import type { EventFormat } from '../src/events/types';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function fixture(format: EventFormat, store = createEventStore()) {
  const made = store.create({
    name: 'Kite Cup', charityName: 'Fictional Cloud', date: '2030-06-15',
    startStyle: 'shotgun', format, mulliganMax: 4,
    groups: ['Red', 'Blue'].map(name => ({ name, players: [{ name: 'Test', role: 'scorer' }] })),
  });
  if (!made.ok) throw Error(made.error);
  const { code, groups } = made.event;
  const phones = groups.map(g => {
    const groupId = g.id, playerId = g.players[0]!.id;
    const result = store.join(code, { groupId, playerId });
    if (!result.ok) throw Error(result.error);
    const data = new Map<string, string>();
    const disk: StorageLike = { getItem: k => data.get(k) ?? null, setItem: (k,v) => { data.set(k,v); } };
    saveSession(sessionFromJoin(code, result)!, disk);
    const actor = { guest: result.token, organizer: null };
    const body = { groupId, playerId, hole: 2, strokes: 5, resetVersion: 0,
      clientSeq: Number.MAX_SAFE_INTEGER, idempotencyKey: 'old-' + groupId };
    return { actor, body, disk };
  });
  return { store, code, phones, admin: made.organizerToken };
}

const rejected = { ok: false, status: 409, resetRequired: true };
for (const format of ['scramble', 'stroke'] as const) describe(format, () => {
  it('holds unsent and lost receipts across reload for two scorers, then accepts new work', async () => {
    const { store, code, phones, admin } = fixture(format);
    vi.stubEnv('EXPO_PUBLIC_EVENT_ORIGIN', 'https://fictional.invalid');
    let server = store;
    let lose = true;
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const response = await serveEvent(new Request(url, init), server);
      if (lose) throw Error('lost');
      return response;
    });
    for (const { disk } of phones) queueEventScore(2, 5, disk, undefined, 0);
    await flushEventOutbox(phones[0]!.disk);
    expect(store.snapshot()[0]!.scores).toHaveLength(1);
    const { actor, body } = phones[0]!;
    expect(store.useMulligan(code, actor.guest, body)).toMatchObject({ duplicate: false });
    expect(store.useMulligan(code, actor.guest, body)).toMatchObject({ duplicate: true });
    expect(store.lockHole(code, admin, { ...body, locked: true }).ok).toBe(true);
    expect(store.clearScores(code, admin, 0)).toMatchObject({ event: { resetVersion: 1 } });
    server = createEventStore();
    server.load(store.snapshot());
    lose = false;
    for (const phone of phones) {
      const { disk, body, actor } = phone;
      expect(server.useMulligan(code, actor.guest, body)).toMatchObject(rejected);
      expect(server.applyScore(code, actor, body)).toMatchObject(rejected);
      expect(server.applyScore(code, { organizer: admin, guest: null }, body)).toMatchObject(rejected);
      expect(localEventScores(code, body.groupId, disk, undefined, 1)).toEqual([]);
      queueEventScore(2, 3, disk, undefined, 1);
      await flushEventOutbox(disk);
      expect(outboxNote(disk)).toContain('reset');
      const held = resetScoresForReview(disk);
      expect(held).toMatchObject([{ hole: 2, strokes: 5, resetVersion: 0 }]);
      dismissResetScores(held.map(e => e.idempotencyKey), disk);
      expect(outboxNote(disk)).toBeNull();
      for (const hole of [2,2,3]) {
        const use = { hole, resetVersion: 1, idempotencyKey: 'fresh-use-' + server.snapshot()[0]!.mulligans.length };
        expect(server.useMulligan(code, actor.guest, use)).toMatchObject({ duplicate: false });
        expect(server.useMulligan(code, actor.guest, use)).toMatchObject({ duplicate: true });
      }
    }
    expect(server.clearScores(code, admin, 0)).toMatchObject(rejected);
    expect(server.lockHole(code, admin, body)).toMatchObject(rejected);
    expect(server.snapshot()[0]).toMatchObject({ locks: [], resetVersion: 1 });
    expect(server.publicView(code)?.rows.map(r => [r.gross, r.mulligansUsed])).toEqual([[3,3],[3,3]]);
  });

  for (const first of ['reset','writes']) it('rechecks score and mulligan on CAS replay, first = ' + first, async () => {
    const { store, code, phones, admin } = fixture(format);
    const adapter = createMemoryEventAdapter();
    await adapter.compareAndSwap(store.snapshot()[0]!, null);
    const { actor, body } = phones[0]!;
    const score = (s: EventStore) => s.applyScore(code, actor, body);
    const use = (s: EventStore) => s.useMulligan(code, actor.guest, body);
    const clear = (s: EventStore) => s.clearScores(code, admin, 0);
    let attempts = 0;
    const delayed = commitOnAdapter(adapter, async s => {
      attempts++;
      const results = first === 'reset' ? [score(s), use(s)] : [clear(s)];
      if (attempts === 1) {
        if (first === 'reset') expect((await commitOnAdapter(adapter, clear)).ok).toBe(true);
        else {
          expect((await commitOnAdapter(adapter, score)).ok).toBe(true);
          expect((await commitOnAdapter(adapter, use)).ok).toBe(true);
        }
      }
      return results;
    });
    expect(await delayed).toMatchObject(first === 'reset' ? [rejected, rejected] : [{ ok: true }]);
    expect(attempts).toBe(2);
    expect((await adapter.read(code))?.event).toMatchObject({ resetVersion: 1, scores: [], seenKeys: [], mulligans: [] });
  });
});

it('migrates an old document in place, refuses ambiguous requests and damaged versions', () => {
  const { store, code, phones, admin } = fixture('stroke');
  const { actor, body } = phones[0]!;
  expect(store.applyScore(code, actor, body).ok).toBe(true);
  const saved = store.snapshot();
  Reflect.deleteProperty(saved[0]!, 'resetVersion');
  store.load(saved);
  expect(store.applyScore(code, actor, body)).toMatchObject({ duplicate: true });
  for (const resetVersion of [undefined, null, '0', false, -1, 0.5, 1]) {
    expect(store.applyScore(code, actor, { ...body, resetVersion })).toMatchObject(rejected);
    expect(store.useMulligan(code, actor.guest, { ...body, resetVersion })).toMatchObject(rejected);
    expect(store.clearScores(code, admin, resetVersion)).toMatchObject(rejected);
  }
  expect(store.snapshot()[0]?.scores).toHaveLength(1);
  saved[0]!.resetVersion = -1;
  expect(() => store.load(saved)).toThrow();
});

it('keeps legacy scores, failed writes and corrupt queues off the wire', async () => {
  const { phones } = fixture('stroke');
  const { disk, body } = phones[0]!;
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  vi.stubEnv('EXPO_PUBLIC_EVENT_ORIGIN','https://fictional.invalid');
  const entry = queueEventScore(2, 5, disk, body.playerId, 0)!;
  disk.setItem(OUTBOX_KEY, JSON.stringify([{ ...entry, resetVersion: undefined }]));
  const failed = { ...disk, setItem: (k:string,v:string) => { if (k !== OUTBOX_KEY) disk.setItem(k,v); } };
  await flushEventOutbox(failed);
  expect(() => queueEventScore(2, 4, failed, undefined, 1)).toThrow();
  await flushEventOutbox(disk);
  expect(resetScoresForReview(disk)).toMatchObject([{ strokes: 5 }]);
  for (const raw of ['{', '{}', '[null]']) {
    disk.setItem(OUTBOX_KEY, raw);
    expect(() => queueEventScore(2, 3, disk, undefined, 1)).toThrow();
    expect(outboxNote(disk)).toContain('Cannot read');
    expect(disk.getItem(OUTBOX_KEY)).toBe(raw);
  }
  expect(fetch).not.toHaveBeenCalled();
});

it('refuses stale file handles, failed reset saves and corrupt reopens', () => {
  const dir = mkdtempSync(join(tmpdir(), 'reset-test-'));
  try {
    const file = join(dir, 'fictional.json');
    const { store, code, phones, admin } = fixture('scramble', openFileEventStore(file));
    const { actor, body } = phones[0]!;
    const stale = openFileEventStore(file);
    expect(store.clearScores(code, admin, 0).ok).toBe(true);
    expect(() => stale.applyScore(code, actor, body)).toThrow();
    expect(() => stale.useMulligan(code, actor.guest, body)).toThrow();
    const reopened = openFileEventStore(file);
    expect(reopened.applyScore(code, actor, body)).toMatchObject(rejected);
    expect(reopened.useMulligan(code, actor.guest, body)).toMatchObject(rejected);
    expect(reopened.applyScore(code, actor, { ...body, resetVersion: 1 }).ok).toBe(true);
    mkdirSync(file + '.lock');
    expect(() => reopened.clearScores(code, admin, 1)).toThrow();
    expect(reopened.snapshot()).toEqual(openFileEventStore(file).snapshot());
    expect(reopened.snapshot()[0]?.scores).toHaveLength(1);
    writeFileSync(file, '{');
    expect(() => openFileEventStore(file)).toThrow();
    expect(readFileSync(file,'utf8')).toBe('{');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

it('retains an uncertain ack and a failed quarantine save without resurrecting the old score', async () => {
  const { store, code, phones, admin } = fixture('scramble');
  const { disk } = phones[0]!;
  vi.stubEnv('EXPO_PUBLIC_EVENT_ORIGIN','https://fictional.invalid');
  const failed = { ...disk, setItem: () => { throw Error('full'); } };
  queueEventScore(1, 4, disk, undefined, 0);
  vi.stubGlobal('fetch', async () => Response.json({ ok: true }));
  await flushEventOutbox(disk);
  expect(outboxNote(disk)).toContain('pending');
  vi.stubGlobal('fetch', (url:string, init:RequestInit) => serveEvent(new Request(url,init),store));
  await expect(flushEventOutbox(failed)).rejects.toThrow();
  expect(store.snapshot()[0]!.scores).toHaveLength(1);
  expect(store.clearScores(code, admin, 0).ok).toBe(true);
  await expect(flushEventOutbox(failed)).rejects.toThrow();
  expect(outboxNote(disk)).toContain('pending');
  expect(store.clearScores(code, admin, 1).ok).toBe(true);
  await flushEventOutbox(disk);
  expect(resetScoresForReview(disk)).toMatchObject([{ resetVersion: 0, strokes: 4 }]);
  expect(store.snapshot()[0]!.scores).toEqual([]);
});

it('replays against a newer JSON document through the Postgres adapter with a mocked driver', async () => {
  const { store, code, phones, admin } = fixture('stroke');
  const { actor, body } = phones[0]!;
  let document = JSON.stringify(store.snapshot()[0]);
  let revision = 7;
  let conflicts = 0;
  const query = vi.fn(async (sql: string, args: unknown[]) => {
    if (sql.startsWith('SELECT')) return [{ document, revision: String(revision) }];
    if (!sql.includes('WHERE code = $1 AND revision = $3') || args[0] !== code) throw Error('Unexpected query');
    if (args[2] !== revision) { conflicts++; return []; }
    document = String(args[1]);
    return [{ revision: ++revision }];
  });
  vi.doMock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
  try {
    const { createPostgresEventAdapter } = await import('../src/events/postgres');
    const db = createPostgresEventAdapter('fictional.invalid');
    let attempts = 0;
    const write = await commitOnAdapter(db, async s => {
      const results = [s.applyScore(code, actor, body), s.useMulligan(code, actor.guest, body)];
      if (++attempts === 1) expect((await commitOnAdapter(db, t => t.clearScores(code,admin,0))).ok).toBe(true);
      return results;
    });
    expect(conflicts).toBe(1);
    expect(write).toMatchObject([rejected, rejected]);
    expect((await db.read(code))?.event).toMatchObject({ resetVersion: 1, scores: [], mulligans: [] });
    expect((await commitOnAdapter(db, s => s.useMulligan(code, actor.guest,
      { hole: 2, idempotencyKey: 'new-postgres-use', resetVersion: 1 }))).ok).toBe(true);
    expect((await db.read(code))?.event.mulligans).toHaveLength(1);
  } finally { vi.doUnmock('@neondatabase/serverless'); }
});

it('shows the scorer a reset rejection and counts a new mulligan on the refreshed card', async () => {
  const { store, code, admin, phones } = fixture('stroke');
  vi.stubGlobal('localStorage', phones[0]!.disk);
  vi.stubEnv('EXPO_PUBLIC_EVENT_ORIGIN','https://fictional.invalid');
  vi.stubGlobal('fetch', (url:string, init:RequestInit) => serveEvent(new Request(url, init),store));
  expect(store.clearScores(code, admin, 0).ok).toBe(true);
  expect(await postMulligan(2, 0)).toContain('reset');
  expect(store.snapshot()[0]?.mulligans).toHaveLength(0);
  expect(await postMulligan(2, 1)).toBeNull();
  expect(store.snapshot()[0]?.mulligans).toHaveLength(1);
});
