import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openFileEventStore } from '../src/events/file-store';
import { createEventStore } from '../src/events/store';
import { commitOnAdapter, createMemoryEventAdapter } from '../src/events/adapter';
import { serveEvent } from '../src/events/serve';
import * as client from '../src/events/client';
import { ConfirmAction } from '../src/events/confirm-action';

import ManageEvent from '../app/event/manage';
import EventRound from '../app/event/round';

const route = vi.hoisted(() => ({ code: '' }));
vi.mock('expo-router', () => ({ useLocalSearchParams: () => route, Stack: { Screen: 'Screen' }, useFocusEffect: () => {} }));
vi.mock('react-native', () => ({ TextInput: 'Input', View: 'View', Text: 'Text', Pressable: 'Pressable' }));
vi.mock('../src/events/pick-logo', () => ({ pickLogoFile: vi.fn() }));
vi.mock('../src/events/qr', () => ({ JoinQr: 'JoinQr' }));
vi.mock('../src/events/event-pick', () => ({ EventPick: 'Pick' }));
vi.mock('../src/events/ui', () => ({
  BigButton: 'Button', Note: 'Note', Choice: 'Choice', EventFrame: 'Frame', EventTitle: 'Title',
  FieldLabel: 'Label', LeaderboardTable: 'Board', LogoFit: 'Logo', ink: {}, inputStyle: {},
}));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

function fixture(format: 'stroke' | 'scramble') {
  const server = createEventStore();
  const made = server.create({
    name: 'Fictional Open', charityName: 'Example', date: '2027-05-23', format, startStyle: 'shotgun',
    groups: [{ name: 'Red', players: [{ name: 'One', role: 'scorer' }, { name: 'Two', role: 'viewer' }] }],
  });
  if (!made.ok) throw Error(made.error);
  const { code, groups } = made.event;
  const group = groups[0]!;
  const joined = server.join(code, { groupId: group.id, playerId: group.players[0]!.id });
  if (!joined.ok) throw Error(joined.error);
  const session = client.sessionFromJoin(code, joined)!;
  const data = new Map<string, string>();
  const disk = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  vi.stubGlobal('localStorage', disk);
  vi.stubEnv('EXPO_PUBLIC_EVENT_ORIGIN', 'https://fictional.invalid');
  client.saveSession(session);
  const post = (url: string, init: RequestInit) => serveEvent(new Request(url, init), server);
  const send = vi.fn(post);
  vi.stubGlobal('fetch', send);
  function lose() {
    send.mockImplementationOnce(async (url, init) => { await post(url, init); throw Error('lost'); });
  }
  const uses = () => server.snapshot()[0]!.mulligans;
  const pending = () => client.pendingMulligans(session)!;
  const actor = { organizer: null, guest: session.token };
  const body = { groupId: group.id, playerId: session.playerId, hole: 2, strokes: 5,
    clientSeq: 1, resetVersion: 0, idempotencyKey: 'fictional-key' };
  return { server, code, group, session, disk, admin: made.organizerToken, post, send, lose, uses, pending, actor, body };
}

for (const format of ['scramble', 'stroke'] as const) describe(format, () => {
  for (const mode of ['lower', 'off', 'scope']) it('replays the original counted receipt after ' + mode, async () => {
    const { server, code, admin, group, lose, pending, uses } = fixture(format);
    if (mode === 'scope') expect(server.update(code, admin, { mulliganScope: 'player', mulliganMax: 1 }).ok).toBe(true);
    expect(await client.postMulligan(1, 0, undefined, group.players[1]!.id)).toBeNull();
    lose();
    expect(await client.postMulligan(2, 0)).toMatch(/pending/);
    const key = pending()[0]!.idempotencyKey;
    expect(server.update(code, admin, { mulliganScope: 'team', mulliganMax: mode === 'off' ? 0 : 1 }).ok).toBe(true);
    server.load(server.snapshot());
    expect(await client.postMulligan(2, 0, key)).toBeNull();
    expect(uses()).toHaveLength(2);
    expect(pending()).toEqual([]);
  });

  it('quarantines a lost use across reset, restart and stale callbacks', async () => {
    const { server, code, admin, lose, uses, pending, session, send, body, actor } = fixture(format);
    lose();
    expect(await client.postMulligan(2, 0)).toMatch(/pending/);
    const key = pending()[0]!.idempotencyKey;
    expect(server.clearScores(code, admin, 0).ok).toBe(true);
    server.load(server.snapshot());
    vi.resetModules();
    const retry = await import('../src/events/client');
    expect(await retry.postMulligan(2, 0, key)).toMatch(/reset/);
    expect(await retry.postMulligan(2, 1, key)).toMatch(/no longer/);
    expect(send).toHaveBeenCalledTimes(2);
    expect(uses()).toHaveLength(0);
    expect(await retry.postMulligan(2, 1)).toBeNull();
    expect(uses()).toHaveLength(1);
    expect(pending()[0]!.idempotencyKey).toBe(key);
    expect(server.applyScore(code, actor, { ...body, resetVersion: 1 }).ok).toBe(true);
    expect(server.clearScores(code, admin, 0)).toMatchObject({ resetRequired: true });
    expect(server.snapshot()[0]!.scores).toHaveLength(1);
    retry.dismissHeldUses(session, 1, [key]);
    expect(pending()).toEqual([]);
  });

  it('persists refusal before releasing an old 409 even if the cap increases', async () => {
    const { server, code, admin, lose, uses, pending, post, send } = fixture(format);
    expect(server.update(code, admin, { mulliganMax: 1 }).ok).toBe(true);
    expect(await client.postMulligan(1, 0)).toBeNull();
    let release!: () => void, ready!: () => void;
    const gate = new Promise<void>(r => { release = r; });
    const started = new Promise<void>(r => { ready = r; });
    send.mockImplementationOnce(async (url, init) => {
      const reply = await post(url, init);
      ready();
      await gate;
      return reply;
    });
    const first = client.postMulligan(2, 0);
    await started;
    const key = pending()[0]!.idempotencyKey;
    expect(server.update(code, admin, { mulliganMax: 4 }).ok).toBe(true);
    server.load(server.snapshot());
    lose();
    expect(await client.postMulligan(2, 0, key)).toMatch(/pending/);
    expect(uses()).toHaveLength(1);
    release();
    expect(await first).toMatch(/used/);
    expect(pending()).toEqual([]);
    expect(await client.postMulligan(2, 0)).toBeNull();
    expect(uses()).toHaveLength(2);
  });

  it('rejects reused keys and never certifies legacy identities without proof', () => {
    const { server, code, session, actor, body, group } = fixture(format);
    expect(server.applyScore(code, actor, body).ok).toBe(true);
    expect(server.useMulligan(code, session.token, body).ok).toBe(true);
    for (const patch of [{ hole: 3 }, { playerId: group.players[1]!.id }]) {
      expect(server.applyScore(code, actor, { ...body, ...patch })).toMatchObject({ status: 409 });
      expect(server.useMulligan(code, session.token, { ...body, ...patch })).toMatchObject({ status: 409 });
    }
    for (const patch of [{ clientSeq: 5 }, { strokes: 3 }])
      expect(server.applyScore(code, actor, { ...body, ...patch })).toMatchObject({ status: 409 });
    expect(server.applyScore(code, { organizer: null, guest: null }, body)).toMatchObject({ status: 401 });
    const saved = server.snapshot();
    delete saved[0]!.scoreReceipts;
    delete saved[0]!.mulligans[0]!.counted;
    server.load(saved);
    expect(server.applyScore(code, actor, body)).toMatchObject({ status: 409 });
    expect(server.useMulligan(code, session.token, body)).toMatchObject({ status: 409 });
  });

  it('holds legacy pending uses without assigning the refreshed version', async () => {
    const { disk, send, session, pending } = fixture(format);
    const slot = `coopr.event.mulligans.v1:${session.code}:${session.groupId}:${session.playerId}`;
    const old = { hole: 2, idempotencyKey: 'mul-123-old' };
    disk.setItem(slot, JSON.stringify([old]));
    expect(await client.postMulligan(2, 0)).toMatch(/Review/);
    expect(await client.postMulligan(2, 1, old.idempotencyKey)).toMatch(/Review/);
    expect(send).not.toHaveBeenCalled();
    expect(pending()).toEqual([old]);
    client.dismissHeldUses(session, 1, [old.idempotencyKey]);
    expect(pending()).toEqual([]);
  });

  it('keeps a score on unrelated and contradictory acknowledgements', async () => {
    const { send, post, session, server } = fixture(format);
    const entry = client.queueEventScore(2, 5, undefined, undefined, 0)!;
    const ok = { ok: true, duplicate: false, stale: false };
    for (const receipt of [ok, ...[{ resetVersion: 1 }, { eventCode: 'OTHER' }, { hole: 3 }, { scorerId: null },
      { groupId: 'other' }, { playerId: 'other' }, { strokes: 2 }, { clientSeq: 0 }, { error: 'uncertain' },
      { idempotencyKey: 'wrong-key' }].map(patch => ({ ...entry, ...ok, ...patch }))]) {
      send.mockResolvedValueOnce(Response.json(receipt));
      await client.flushEventOutbox();
      expect(client.localEventScores(session.code, session.groupId, undefined, undefined, 0)).toHaveLength(1);
    }
    expect(server.snapshot()[0]!.scores).toHaveLength(0);
    send.mockImplementation(post);
    await client.flushEventOutbox();
    expect(client.outboxNote()).toBeNull();
    expect(server.snapshot()[0]!.scores).toHaveLength(1);
  });

  it('rechecks a delayed refusal against an accepted concurrent winner', async () => {
    const { server, code, admin, session, body } = fixture(format);
    expect(server.update(code, admin, { mulliganMax: 0 }).ok).toBe(true);
    const db = createMemoryEventAdapter();
    await db.compareAndSwap(server.snapshot()[0]!, null);
    let attempts = 0;
    const outcome = await commitOnAdapter(db, async s => {
      const result = s.useMulligan(code, session.token, body);
      if (++attempts === 1) {
        expect(result).toMatchObject({ status: 409 });
        await commitOnAdapter(db, other => other.update(code, admin, { mulliganMax: 2 }));
        await commitOnAdapter(db, other => other.useMulligan(code, session.token, body));
      }
      return result;
    });
    expect(attempts).toBe(2);
    expect(outcome).toMatchObject({ ok: true, duplicate: true });
    expect((await db.read(code))!.event.mulligans).toHaveLength(1);
  });

  it('reopens file receipts and rejects stale handles after reset', () => {
    const { server, code, session, actor, body, admin } = fixture(format);
    const file = join(mkdtempSync(join(tmpdir(), 'contract-')), 'fictional.json');
    const first = openFileEventStore(file);
    first.load(server.snapshot());
    expect(first.applyScore(code, actor, body).ok).toBe(true);
    expect(first.useMulligan(code, session.token, body).ok).toBe(true);
    const second = openFileEventStore(file);
    expect(second.applyScore(code, actor, body)).toMatchObject({ duplicate: true });
    expect(second.useMulligan(code, session.token, body)).toMatchObject({ duplicate: true });
    expect(second.clearScores(code, admin, 0).ok).toBe(true);
    expect(() => first.useMulligan(code, session.token, { ...body, idempotencyKey: 'new-stale-key' })).toThrow();
    expect(openFileEventStore(file).useMulligan(code, session.token, body)).toMatchObject({ resetRequired: true });
  });
});

for (const label of ['Clear scores, mulligans and hole locks', 'Discard reviewed scores held by reset', 'Discard reviewed held mulligans']) {
  it('requires current explicit confirmation for ' + label, async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    let tree!: ReactTestRenderer;
    const run = vi.fn();
    const render = (scope: string) => createElement(ConfirmAction, { label, scope, warning: 'Cannot undo', run });
    await act(async () => { tree = create(render('round0')); });
    const tap = (value: string) => tree.root.findByProps({ label: value, tone: 'navy' }).props.onPress();
    const confirm = () => tree.root.findAllByProps({ label: 'Confirm: ' + label })[0]!.props.onPress;
    await act(async () => { tap(label); });
    const cancelled = confirm();
    await act(async () => { tap('Cancel'); cancelled(); });
    expect(run).not.toHaveBeenCalled();
    await act(async () => { tap(label); });
    const stale = confirm();
    await act(async () => { tree.update(render('round1')); });
    await act(async () => { stale(); });
    expect(run).not.toHaveBeenCalled();
    await act(async () => { tap(label); });
    const current = confirm();
    await act(async () => { current(); current(); });
    expect(run).toHaveBeenCalledTimes(1);
    await act(async () => { tree.unmount(); });
  });
}

it('reuses a desk correction across restart without overwriting a newer score', async () => {
  const { server, admin, actor, code, body, lose, send } = fixture('stroke');
  lose();
  expect(await client.postDeskScore(code, admin, body)).toBeTruthy();
  expect(server.applyScore(code, actor, { ...body, clientSeq: Number.MAX_SAFE_INTEGER,
    strokes: 3, idempotencyKey: 'newer-score' }).ok).toBe(true);
  vi.resetModules();
  const restarted = await import('../src/events/client');
  expect(await restarted.postDeskScore(code, admin, body)).toMatch(/acknowledged/);
  expect(send.mock.calls[0]![1].body).toEqual(send.mock.calls[1]![1].body);
  expect(server.snapshot()[0]!.scores[0]!.strokes).toBe(3);
});

it('ignores a matching-looking reply with a different owner, round or inconsistent result', async () => {
  const { lose, pending, send, session, uses } = fixture('stroke');
  lose();
  await client.postMulligan(2, 0);
  const original = pending()[0]!;
  const valid = { ...original, final: true, eventCode: session.code, scorerId: session.playerId,
    groupId: session.groupId, ok: true, duplicate: true, used: 1, cap: 4 };
  for (const patch of [{ scorerId: 'other' }, { playerId: 'other' }, { groupId: 'other' }, { eventCode: 'other' },
    { resetVersion: 1 }, { resetRequired: true }, { final: false }, { used: 5 }, { cap: 0 }]) {
    send.mockResolvedValueOnce(Response.json({ ...valid, ...patch }));
    expect(await client.postMulligan(2, 0)).toMatch(/pending/);
    expect(pending()).toEqual([original]);
  }
  expect(await client.postMulligan(2, 0)).toBeNull();
  expect(uses()).toHaveLength(1);
});

for (const format of ['scramble', 'stroke'] as const) it(format + ' mocked SQL driver replays receipts and reset conflicts', async () => {
  const { server, code, admin, session, actor, body } = fixture(format);
  let document = JSON.stringify(server.snapshot()[0]);
  let revision = 1;
  const query = vi.fn(async (sql: string, args: unknown[]) => {
    if (sql.startsWith('SELECT')) return [{ document, revision: String(revision) }];
    if (!sql.includes('WHERE code = $1 AND revision = $3') || args[0] !== code) throw Error('Unexpected query');
    if (args[2] !== revision) return [];
    document = String(args[1]);
    return [{ revision: ++revision }];
  });
  vi.resetModules();
  vi.doMock('@neondatabase/serverless', () => ({ neon: () => ({ query }) }));
  try {
    const { createPostgresEventAdapter } = await import('../src/events/postgres');
    const db = createPostgresEventAdapter('fictional.invalid');
    const use = () => commitOnAdapter(db, s => s.useMulligan(code, session.token, body));
    const replies = await Promise.all([use(), use()]);
    expect(replies.filter(r => r.ok && !r.duplicate)).toHaveLength(1);
    expect(replies.filter(r => r.ok && r.duplicate)).toHaveLength(1);
    await commitOnAdapter(db, s => s.update(code, admin, { mulliganMax: 0 }));
    expect(await use()).toMatchObject({ duplicate: true, used: 1, cap: 4 });
    const refused = { ...body, idempotencyKey: 'refused-once' };
    expect(await commitOnAdapter(db, s => s.useMulligan(code, session.token, refused))).toHaveProperty('refusal');
    await commitOnAdapter(db, s => s.update(code, admin, { mulliganMax: 3 }));
    expect(await commitOnAdapter(db, s => s.useMulligan(code, session.token, refused))).toHaveProperty('refusal');
    let attempts = 0;
    const results = await commitOnAdapter(db, async s => {
      const pair = [s.applyScore(code, actor, body), s.useMulligan(code, session.token, { ...body, idempotencyKey: 'late-write' })];
      if (++attempts === 1) await commitOnAdapter(db, store => store.clearScores(code, admin, 0));
      return pair;
    });
    expect(attempts).toBe(2);
    expect(results.every(result => !result.ok && result.resetRequired)).toBe(true);
    expect((await db.read(code))!.event).toMatchObject({ scores: [], mulligans: [], refusedUses: [], scoreReceipts: [], resetVersion: 1 });
  } finally { vi.doUnmock('@neondatabase/serverless'); }
});

it('requires confirmation on the actual organizer and scorer screens', async () => {
  const { code, server, admin, disk, session, pending, body, actor } = fixture('stroke');
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  route.code = code;
  client.saveOrganizerToken(code, admin);
  expect(server.applyScore(code, actor, body).ok).toBe(true);
  expect(server.useMulligan(code, session.token, body).ok).toBe(true);
  expect(server.lockHole(code, admin, { ...body, locked: true }).ok).toBe(true);
  let tree!: ReactTestRenderer;
  const tap = async (label: string) => act(async () => {
    tree.root.findAllByProps({ label }).find((node: { type: unknown }) => node.type === 'Button')!.props.onPress();
  });
  await act(async () => { tree = create(createElement(ManageEvent)); });
  const clear = 'Clear scores, mulligans and hole locks';
  await tap(clear);
  await tap('Cancel');
  expect(server.snapshot()[0]!.resetVersion).toBe(0);
  await tap(clear);
  await tap('Confirm: ' + clear);
  expect(server.snapshot()[0]).toMatchObject({ resetVersion: 1, scores: [], locks: [], mulligans: [] });
  await act(async () => { tree.unmount(); });
  client.rememberPublicEvent(server.publicView(code)!);
  client.queueEventScore(2, 4, disk, undefined, 0);
  await client.flushEventOutbox();
  await client.postMulligan(2, 0);
  await act(async () => { tree = create(createElement(EventRound)); });
  for (const label of ['Discard reviewed scores held by reset', 'Discard reviewed held mulligans']) {
    const remaining = () => label.includes('scores') ? client.resetScoresForReview() : pending();
    await tap(label);
    await tap('Cancel');
    expect(remaining()).toHaveLength(1);
    await tap(label);
    await tap('Confirm: ' + label);
    expect(remaining()).toHaveLength(0);
  }
  await act(async () => { tree.unmount(); });
});

for (const status of [400, 409, 503]) it('same score identity survives lost ACK then generic ' + status, async () => {
  const { lose, send, server, disk } = fixture('scramble');
  const entry = client.queueEventScore(2, 5, disk, undefined, 0)!;
  lose();
  await client.flushEventOutbox(disk);
  send.mockResolvedValueOnce(Response.json({ error: 'Unknown outcome' }, { status }));
  await client.flushEventOutbox(disk);
  expect(JSON.parse(disk.getItem(client.OUTBOX_KEY)!)).toEqual([entry]);
  vi.resetModules();
  await (await import('../src/events/client')).flushEventOutbox(disk);
  expect(send.mock.calls[0]![1].body).toEqual(send.mock.calls[2]![1].body);
  expect(client.outboxNote(disk)).toBeNull();
  expect(server.snapshot()[0]!.scores).toHaveLength(1);
});

it('holds an actual lock while leaving other scores available to sync', async () => {
  const { server, code, admin, body, disk } = fixture('stroke');
  expect(server.lockHole(code, admin, { ...body, locked: true }).ok).toBe(true);
  client.queueEventScore(2, 5, disk, undefined, 0);
  client.queueEventScore(3, 4, disk, undefined, 0);
  await client.flushEventOutbox(disk);
  expect(JSON.parse(disk.getItem(client.OUTBOX_KEY)!)).toMatchObject([{ status: 'conflict', hole: 2 }]);
  expect(server.snapshot()[0]!.scores).toMatchObject([{ hole: 3 }]);
});

it('preserves distinct pending players on the same stroke hole', async () => {
  const { group, lose, pending, uses } = fixture('stroke');
  for (const player of group.players) {
    lose();
    expect(await client.postMulligan(1, 0, undefined, player.id)).toMatch(/pending/);
  }
  expect(pending()).toHaveLength(2);
  const retries = pending().map(entry => client.postMulligan(1, 0, entry.idempotencyKey, entry.playerId));
  expect(await Promise.all(retries)).toEqual([null, null]);
  expect(pending()).toEqual([]);
  expect(uses().map(item => item.playerId)).toEqual(group.players.map(item => item.id));
});

for (const format of ['stroke', 'scramble'] as const) describe(format + ' scoring guards', () => {
  it('freezes the authorizing player allowance across lost ACK, restart and another rule change', async () => {
    const { server, code, admin, group, lose, pending, uses, session } = fixture(format);
    const target = group.players[1]!.id;
    expect(server.update(code, admin, { mulliganMax: 4, mulliganScope: 'team' }).ok).toBe(true);
    expect(await client.postMulligan(1, 0)).toBeNull();
    expect(await client.postMulligan(2, 0)).toBeNull();
    expect(server.update(code, admin, { mulliganMax: 1, mulliganScope: 'player' }).ok).toBe(true);
    lose();
    expect(await client.postMulligan(3, 0, undefined, target)).toMatch(/pending/);
    const entry = pending()[0]!;
    expect(uses()[2]?.counted).toEqual({ used: 1, cap: 1 });
    expect(server.update(code, admin, { mulliganScope: 'team', mulliganMax: 0 }).ok).toBe(true);
    server.load(server.snapshot());
    expect(server.useMulligan(code, session.token, entry)).toMatchObject({ duplicate: true, used: 1, cap: 1 });
    expect(await client.postMulligan(3, 0, entry.idempotencyKey, target)).toBeNull();
    expect(pending()).toEqual([]);
    expect(uses()).toHaveLength(3);
  });

  it('requires a numeric score or explicit clear and leaves rejected keys reusable', () => {
    const { server, code, actor, body } = fixture(format);
    expect(server.applyScore(code, actor, body).ok).toBe(true);
    const next = { ...body, clientSeq: 2, idempotencyKey: 'explicit-clear' };
    for (const strokes of [undefined, false, true, '5', [5], 0, 26, 1.5]) {
      expect(server.applyScore(code, actor, { ...next, strokes })).toMatchObject({ status: 400 });
    }
    expect(server.snapshot()[0]!.scores[0]?.strokes).toBe(5);
    expect(server.applyScore(code, actor, { ...next, strokes: null })).toMatchObject({ ok: true, duplicate: false });
    expect(server.snapshot()[0]!.scores[0]?.strokes).toBeNull();
  });

  it('rejects malformed targets before counting or replaying a use', () => {
    const { server, code, session, body, uses } = fixture(format);
    const use = (playerId: unknown) => server.useMulligan(code, session.token, { ...body, playerId });
    for (const id of [null, 42, true, {}, [body.playerId], '', 'unknown']) {
      expect(use(id)).toMatchObject({ status: 400 });
    }
    expect(uses()).toEqual([]);
    expect(use(undefined)).toMatchObject({ ok: true, playerId: session.playerId });
    expect(use(null)).toMatchObject({ status: 400 });
    expect(uses()).toHaveLength(1);
  });

  it('preserves an unattributed score through a new tap and sync on the same hole', async () => {
    const { disk, session, code, group, send, server } = fixture(format);
    const orphan = client.queueEventScore(2, 5, disk, undefined, 0)!;
    delete orphan.scorerId;
    disk.setItem(client.OUTBOX_KEY, JSON.stringify([orphan]));
    await client.flushEventOutbox(disk);
    expect(send).not.toHaveBeenCalled();
    expect(client.localEventScores(code, group.id, disk, session.playerId, 0)).toEqual([]);
    expect(client.outboxNote(disk)).toMatch(/identity missing/);
    client.queueEventScore(2, 4, disk, undefined, 0);
    await client.flushEventOutbox(disk);
    expect(send).toHaveBeenCalledTimes(1);
    expect(server.snapshot()[0]!.scores[0]?.strokes).toBe(4);
    expect(JSON.parse(disk.getItem(client.OUTBOX_KEY)!)).toEqual([orphan]);
  });

  it('keeps the same score key until a conflict-free receipt arrives', async () => {
    const { send, disk, lose, server } = fixture(format);
    const entry = client.queueEventScore(2, 5, disk, undefined, 0)!;
    lose();
    await client.flushEventOutbox(disk);
    for (const scoreConflict of ['locked', 'identity', null, false]) {
      send.mockResolvedValueOnce(Response.json({ ...entry, error: undefined, ok: true, duplicate: true, stale: false, scoreConflict }));
      await client.flushEventOutbox(disk);
      expect(JSON.parse(disk.getItem(client.OUTBOX_KEY)!)).toEqual([entry]);
    }
    await client.flushEventOutbox(disk);
    expect(JSON.parse(disk.getItem(client.OUTBOX_KEY)!)).toEqual([]);
    expect(server.snapshot()[0]!.scores).toHaveLength(1);
  });
});

for (const format of ['stroke', 'scramble'] as const) describe(format + ' final scoring checks', () => {
  const csv = 'Team name,Golfer 1,Golfer 2\nRed,One,Two';

  it('preserves a refusal-only roster and allows replacement after explicit reset', () => {
    const { server, code, admin, session, body } = fixture(format);
    const file = join(mkdtempSync(join(tmpdir(), 'refused-roster-')), 'fictional.json');
    const first = openFileEventStore(file);
    first.load(server.snapshot());
    expect(first.update(code, admin, { mulliganMax: 0 }).ok).toBe(true);
    const refused = first.useMulligan(code, session.token, body);
    expect(refused).toHaveProperty('refusal');
    expect(first.importTeams(code, admin, csv)).toMatchObject({ status: 409 });
    const next = openFileEventStore(file);
    expect(next.update(code, admin, { mulliganMax: 1 }).ok).toBe(true);
    expect(next.useMulligan(code, session.token, body)).toEqual(refused);
    expect(next.useMulligan(code, session.token, { ...body, idempotencyKey: 'distinct-use' }).ok).toBe(true);
    expect(next.clearScores(code, admin, 0).ok).toBe(true);
    expect(next.importTeams(code, admin, csv).ok).toBe(true);
    expect(next.useMulligan(code, session.token, body)).toMatchObject({ resetRequired: true });
  });

  it('protects locks before any scores exist', () => {
    const { server, code, admin, body } = fixture(format);
    expect(server.lockHole(code, admin, { ...body, locked: true }).ok).toBe(true);
    const original = server.snapshot();
    expect(server.importTeams(code, admin, csv)).toMatchObject({ status: 409 });
    expect(server.snapshot()).toEqual(original);
  });

  it('independently rejects malformed holes, sequences and limits without mutation', () => {
    const { server, code, actor, session, body, admin } = fixture(format);
    const before = server.snapshot();
    for (const value of [true, false, '1', null, [1], {}, 1.5, -1, Number.MAX_SAFE_INTEGER + 1]) {
      expect(server.applyScore(code, actor, { ...body, clientSeq: value })).toMatchObject({ status: 400 });
      expect(server.applyScore(code, actor, { ...body, hole: value })).toMatchObject({ status: 400 });
      expect(server.lockHole(code, admin, { ...body, hole: value, locked: true })).toMatchObject({ status: 400 });
      expect(server.useMulligan(code, session.token, { ...body, hole: value })).toMatchObject({ status: 400 });
      expect(server.update(code, admin, { mulliganMax: value, mulliganScope: 'player' })).toMatchObject({ status: 400 });
    }
    expect(server.snapshot()).toEqual(before);
  });

  it('does not save malformed organizer limits or silently replace zero', async () => {
    const { code, admin, server, send } = fixture(format);
    route.code = code;
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    client.saveOrganizerToken(code, admin);
    let tree!: ReactTestRenderer;
    await act(async () => { tree = create(createElement(ManageEvent)); });
    try {
      const input = () => tree.root.findByProps({ accessibilityLabel: 'Mulligan limit' });
      for (const value of ['', '-1', '1.1', '1e1', '0x10', '21', '0', '20']) {
        await act(async () => { input().props.onChangeText(value); });
        await act(async () => { tree.root.findAllByProps({ label: 'Save rules' })[0]!.props.onPress(); });
        expect(server.snapshot()[0]!.mulliganMax).toBe(value === '0' ? 0 : value === '20' ? 20 : 4);
      }
      expect(send.mock.calls.filter(([, init]) => init.method === 'PATCH')).toHaveLength(2);
    } finally { await act(async () => tree.unmount()); }
  });

  it('never stores malformed targets or invalid local scores', async () => {
    const { send, pending, disk } = fixture(format);
    for (const bad of [null, 0, true, {}, ['x'], '', '  ', ' x']) {
      expect(await client.postMulligan(2, 0, undefined, bad as string)).toBeTruthy();
      expect(client.queueEventScore(2, 4, disk, bad as string, 0)).toBeNull();
    }
    for (const score of [0, 26, NaN, Infinity, 2.5]) expect(client.queueEventScore(2, score, disk, undefined, 0)).toBeNull();
    expect(send).not.toHaveBeenCalled();
    expect(pending()).toEqual([]);
    expect(disk.getItem(client.OUTBOX_KEY)).toBeNull();
  });

  it('retains the original score across mutually exclusive or mismatched failure signals', async () => {
    const { disk, send, server } = fixture(format);
    const entry = client.queueEventScore(1, 5, disk, undefined, 0)!;
    for (const patch of [{ ok: true }, { duplicate: false }, { scoreConflict: 'identity' }, { stale: true },
      { idempotencyKey: 'wrong-key' }, { error: '' }, { used: 1 }, { rejection: 'mulligan-limit' }]) {
      send.mockResolvedValueOnce(Response.json({ error: 'Held', resetRequired: true, ...patch }, { status: 409 }));
      await client.flushEventOutbox(disk);
      expect(JSON.parse(disk.getItem(client.OUTBOX_KEY)!)).toEqual([entry]);
    }
    await client.flushEventOutbox(disk);
    expect(server.snapshot()[0]!.scores[0]?.idempotencyKey).toBe(entry.idempotencyKey);
  });

  it('keeps one committed key through unsafe caps and score-only reply fields', async () => {
    const { lose, send, pending, code, session, uses } = fixture(format);
    lose();
    await client.postMulligan(1, 0);
    const entry = pending()[0]!;
    const reply = { ...entry, ok: true, duplicate: true, final: true, eventCode: code, groupId: session.groupId,
      scorerId: session.playerId, used: 1, cap: 4 };
    for (const patch of [{ cap: Number.MAX_SAFE_INTEGER + 1 }, { stale: false }, { strokes: null }, { clientSeq: 1 }]) {
      send.mockResolvedValueOnce(Response.json({ ...reply, ...patch }));
      expect(await client.postMulligan(1, 0, entry.idempotencyKey)).toBeTruthy();
      expect(pending()).toEqual([entry]);
    }
    expect(await client.postMulligan(1, 0, entry.idempotencyKey)).toBeNull();
    expect(await client.postMulligan(1, 0)).toBeNull();
    expect(uses()).toHaveLength(2);
    expect(uses()[1]?.idempotencyKey).not.toBe(entry.idempotencyKey);
  });
});

it('final scoring checks keep a scramble draft and team score separate from a player retry', async () => {
  const { code, server, admin, session, group, uses, pending, lose, disk } = fixture('scramble');
  expect(server.update(code, admin, { mulliganScope: 'player', mulliganMax: 1 }).ok).toBe(true);
  client.rememberPublicEvent(server.publicView(code)!);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  route.code = code;
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(createElement(EventRound)); });
  const tap = async (label: string) => act(async () => {
    tree.root.findAllByProps({ label }).find((node: { type: unknown }) => node.type === 'Button')!.props.onPress();
  });
  try {
    await act(async () => { tree.root.findByProps({ accessibilityLabel: 'Add stroke' }).props.onPress(); });
    const saveLabel = () => tree.root.findAll((n: { props: { label?: string } }) => /^Save \d+ on hole/.test(n.props.label ?? ''))[0]!.props.label;
    const draft = saveLabel();
    await tap('Two');
    expect(saveLabel()).toBe(draft);
    lose();
    await tap('Mulligan · 0/2');
    expect(pending()[0]?.playerId).toBe(group.players[1]!.id);
    await tap('One');
    await tap('Retry pending mulligan · hole 1 · Two');
    expect(pending()).toEqual([]);
    expect(uses()).toHaveLength(1);
    await tap('Two');
    await tap(draft);
    expect(JSON.parse(disk.getItem(client.OUTBOX_KEY)!)[0].playerId).toBe(session.playerId);
  } finally { await act(async () => tree.unmount()); }
});
