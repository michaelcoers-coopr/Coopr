import { afterEach, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import EventRound from '../app/event/round';
import { createEventStore } from '../src/events/store';
import { commitOnAdapter, createMemoryEventAdapter } from '../src/events/adapter';
import { serveEvent } from '../src/events/serve';
import * as client from '../src/events/client';

vi.mock('expo-router', () => ({ Stack: { Screen: 'Screen' }, useFocusEffect: () => {} }));
vi.mock('react-native', () => ({ View: 'View', Text: 'Text', Pressable: 'Pressable' }));
vi.mock('../src/events/event-pick', () => ({ EventPick: 'EventPick' }));
vi.mock('../src/events/ui', () => ({ EventFrame: 'Frame', BigButton: 'Button', Note: 'Note', ink: {} }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function fixture() {
  const server = createEventStore();
  const made = server.create({
    name: 'Panthers Golf Classic', charityName: 'Example', date: '2027-05-23',
    format: 'scramble', startStyle: 'shotgun',
    groups: ['Red', 'Blue'].map(name => ({ name, players: [{ name: 'Jo', role: 'scorer' }] })),
  });
  if (!made.ok) throw new Error(made.error);
  const { code, groups } = made.event;
  function join(index: number) {
    const group = groups[index]!;
    const joined = server.join(code, { groupId: group.id, playerId: group.players[0]!.id });
    if (!joined.ok) throw new Error(joined.error);
    return client.sessionFromJoin(code, joined)!;
  }
  const data = new Map<string, string>();
  const disk = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  vi.stubGlobal('localStorage', disk);
  vi.stubEnv('EXPO_PUBLIC_EVENT_ORIGIN', 'https://event.test');
  const session = join(0);
  client.saveSession(session);
  client.rememberPublicEvent(made.event);
  const uses = () => server.snapshot()[0]!.mulligans;
  const post = (url: string, init: RequestInit) => serveEvent(new Request(url, init), server);
  const send = vi.fn(post);
  vi.stubGlobal('fetch', send);
  function loseReceipt() {
    send.mockImplementationOnce(async (url, init) => {
      await post(url, init); // The real handler has already committed to the in-memory store.
      throw new Error('Connection lost before the receipt arrived');
    });
  }
  return { send, post, uses, loseReceipt, session, join, data, disk, server };
}

for (const restart of [false, true]) {
  it('counts only once after a lost receipt and ' + (restart ? 'app restart' : 'immediate retry'), async () => {
    const { loseReceipt, uses, send } = fixture();
    loseReceipt();
    expect(await client.postMulligan(2, 0)).toBeTruthy();
    expect(uses()).toHaveLength(1);
    if (restart) vi.resetModules();
    const retry = restart ? await import('../src/events/client') : client;
    expect(await retry.postMulligan(2, 0)).toBeNull();
    expect(uses()).toHaveLength(1);
    expect(send.mock.calls[1]![1].body).toEqual(send.mock.calls[0]![1].body);
    expect(retry.pendingMulligans(retry.loadSession()!)).toEqual([]);
  });
}

it('survives a committed adapter write, a lost response and simultaneous retries on fresh stores', async () => {
  const { server, session, send } = fixture();
  const adapter = createMemoryEventAdapter();
  await adapter.compareAndSwap(server.snapshot()[0]!, null);
  const request = (url: string, init: RequestInit) =>
    commitOnAdapter(adapter, store => serveEvent(new Request(url, init), store));
  send.mockImplementation(request).mockImplementationOnce(async (url, init) => {
    await request(url, init);
    throw new Error('Lost response after write');
  });
  expect(await client.postMulligan(7, 0)).toMatch(/pending/);
  const saved = await adapter.read(session.code);
  expect(saved?.event.mulligans).toHaveLength(1);
  const key = client.pendingMulligans(session)![0]!.idempotencyKey;
  expect(await Promise.all([client.postMulligan(7, 0, key), client.postMulligan(7, 0, key)])).toEqual([null, null]);
  expect((await adapter.read(session.code))?.revision).toBe(saved?.revision);
  const board = await client.loadPublicEvent(session.code);
  expect(board?.rows.find(row => row.groupId === session.groupId)?.mulligansUsed).toBe(1);
  expect(client.pendingMulligans(session)).toEqual([]);
});

it('preserves each offline hole and the score queue independently until reconnect', async () => {
  const { send, uses, session, post } = fixture();
  send.mockRejectedValue(new Error('Offline'));
  client.queueEventScore(2, 5, undefined, undefined, 0);
  for (const hole of [2, 3, 2]) expect(await client.postMulligan(hole, 0)).toMatch(/pending/i);
  expect(uses()).toHaveLength(0);
  const pending = client.pendingMulligans(session)!;
  expect(pending.map(p => p.hole)).toEqual([2, 3]);
  send.mockImplementation(post);
  await client.flushEventOutbox();
  expect(client.outboxNote()).toBeNull();
  expect(uses()).toHaveLength(0);
  for (const item of pending.reverse()) expect(await client.postMulligan(item.hole, 0, item.idempotencyKey)).toBeNull();
  expect(uses().map(u => u.hole)).toEqual([3, 2]);
  expect(client.pendingMulligans(session)).toEqual([]);
});

it('cannot replay a stale retry or let a late reply erase the next use', async () => {
  const { send, post, session, uses, loseReceipt } = fixture();
  let release!: () => void;
  const delay = new Promise<void>(resolve => { release = resolve; });
  send.mockImplementationOnce(async (url, init) => {
    const receipt = await post(url, init);
    await delay;
    return receipt;
  });
  const first = client.postMulligan(5, 0);
  const key = client.pendingMulligans(session)![0]!.idempotencyKey;
  expect(await client.postMulligan(5, 0, key)).toBeNull();
  expect(uses()).toHaveLength(1);
  loseReceipt();
  await client.postMulligan(5, 0);
  expect(await client.postMulligan(5, 0, key)).toMatch(/no longer pending/);
  expect(send).toHaveBeenCalledTimes(3);
  release();
  expect(await first).toBeNull();
  expect(client.pendingMulligans(session)).toEqual([{ hole: 5, resetVersion: 0, playerId: session.playerId, idempotencyKey: uses()[1]!.idempotencyKey }]);
  expect(await client.postMulligan(5, 0)).toBeNull();
  expect(uses()).toHaveLength(2);
});

it('counts four distinct same-hole uses, confirms the last at cap and rejects a fifth', async () => {
  const { uses, loseReceipt, session } = fixture();
  vi.spyOn(Date, 'now').mockReturnValue(Date.now());
  for (let i = 0; i < 3; i++) expect(await client.postMulligan(1, 0)).toBeNull();
  loseReceipt();
  expect(await client.postMulligan(1, 0)).toMatch(/pending/);
  expect(await client.postMulligan(1, 0)).toBeNull();
  expect(await client.postMulligan(1, 0)).toBe('This team has used its 4 mulligans.');
  expect(uses()).toHaveLength(4);
  expect(new Set(uses().map(u => u.idempotencyKey)).size).toBe(4);
  expect(client.pendingMulligans(session)).toEqual([]);
});

it('isolates pending uses by event, team and scorer and blocks a second phone joining as viewer', async () => {
  const { session, join, uses, loseReceipt, send } = fixture();
  loseReceipt();
  await client.postMulligan(8, 0);
  const key = client.pendingMulligans(session)![0]!.idempotencyKey;
  for (const field of ['code', 'groupId', 'playerId']) {
    expect(client.pendingMulligans({ ...session, [field]: 'other' })).toEqual([]);
  }
  const viewer = join(0);
  expect(viewer.role).toBe('viewer');
  client.saveSession(viewer);
  expect(await client.postMulligan(8, 0, key)).toMatch(/scorer/);
  client.saveSession(join(1));
  expect(await client.postMulligan(8, 0, key)).toMatch(/no longer pending/);
  expect(send).toHaveBeenCalledTimes(1);
  expect(await client.postMulligan(8, 0)).toBeNull();
  client.saveSession(session);
  expect(await client.postMulligan(8, 0, key)).toBeNull();
  expect(uses()).toHaveLength(2);
});

it('keeps the same key through uncertain responses and an expired session', async () => {
  const { session, send, uses, loseReceipt } = fixture();
  loseReceipt();
  await client.postMulligan(9, 0);
  const saved = client.pendingMulligans(session);
  for (const status of [200, 401, 403, 429, 503]) {
    send.mockResolvedValueOnce(Response.json({ ok: true }, { status }));
    expect(await client.postMulligan(9, 0)).toMatch(status === 401 || status === 403 ? /event desk/ : /pending/);
    expect(client.pendingMulligans(session)).toEqual(saved);
  }
  expect(await client.postMulligan(9, 0)).toBeNull();
  expect(uses()).toHaveLength(1);
});

it('does not send when the pending record cannot be saved or read', async () => {
  const { disk, data, send, session } = fixture();
  const save = disk.setItem;
  let slot = '';
  disk.setItem = (k, v) => {
    if (k === client.SEQ_KEY) save(k, v);
    else slot = k; // Simulate a silent write failure.
  };
  expect(await client.postMulligan(4, 0)).toMatch(/Not sent/);
  expect(slot).toBeTruthy();
  data.set(slot, '{');
  expect(client.pendingMulligans(session)).toBeNull();
  expect(await client.postMulligan(4, 0)).toMatch(/Cannot read/);
  expect(send).not.toHaveBeenCalled();
});

it('keeps the key if clearing a confirmed receipt fails', async () => {
  const { disk, session, uses } = fixture();
  const save = disk.setItem;
  disk.setItem = (k, v) => {
    if (v === '[]') throw new Error('Storage full');
    save(k, v);
  };
  expect(await client.postMulligan(6, 0)).toMatch(/storage/);
  expect(client.pendingMulligans(session)).toHaveLength(1);
  disk.setItem = save;
  expect(await client.postMulligan(6, 0)).toBeNull();
  expect(uses()).toHaveLength(1);
});

it('shows pending on the card after navigation and remount, then confirms the original hole', async () => {
  const { loseReceipt, uses } = fixture();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  let tree!: ReactTestRenderer;
  const mount = () => act(async () => { tree = create(createElement(EventRound)); });
  const unmount = () => act(async () => { tree.unmount(); });
  const tap = (label: string) => act(async () => { tree.root.findByProps({ label }).props.onPress(); });
  const retry = 'Retry pending mulligan · hole 1';
  await mount();
  loseReceipt();
  await tap('Mulligan · 0/4');
  expect(tree.root.findByProps({ accessibilityLiveRegion: 'polite' }).props.children).toMatch(/pending/);
  expect(tree.root.findAllByProps({ label: 'Mulligan · 0/4' })).toHaveLength(0);
  await unmount();
  await mount();
  await act(async () => { tree.root.findByProps({ accessibilityLabel: 'Review hole 3' }).props.onPress(); });
  await tap(retry);
  expect(tree.root.findByProps({ accessibilityLiveRegion: 'polite' }).props.children).toBe('Mulligan counted on hole 1');
  expect(tree.root.findAllByProps({ label: retry })).toHaveLength(0);
  expect(uses().map(u => u.hole)).toEqual([1]);
  // Polling is disabled here. Refresh the cached card before checking the actual cap message.
  for (let i = 0; i < 3; i++) await client.postMulligan(3, 0);
  await client.loadPublicEvent(client.loadSession()!.code);
  await unmount();
  await mount();
  await tap('Mulligan · 4/4');
  expect(tree.root.findByProps({ accessibilityLiveRegion: 'polite' }).props.children).toBe('This team has used its 4 mulligans.');
  expect(tree.root.findAllByProps({ label: retry })).toHaveLength(0);
  await unmount();
});

for (const status of [400, 409]) {
  it('retains the committed use after a lost ACK and generic ' + status, async () => {
    const { send, loseReceipt, session, uses } = fixture();
    loseReceipt();
    await client.postMulligan(2, 0);
    expect(uses()).toHaveLength(1);
    const original = client.pendingMulligans(session);
    send.mockResolvedValueOnce(Response.json({ error: 'Bad request.' }, { status }));
    const message = await client.postMulligan(2, 0);
    const pending = client.pendingMulligans(session);
    vi.resetModules();
    const restarted = await import('../src/events/client');
    expect(await restarted.postMulligan(2, 0)).toBeNull();
    expect(uses()).toHaveLength(1);
    expect(message).toMatch(/pending/i);
    expect(pending).toEqual(original);
    expect(new Set(send.mock.calls.map(([, init]) => init.body)).size).toBe(1);
    expect(restarted.pendingMulligans(session)).toEqual([]);
  });
}

it('keeps the original key through malformed, contradictory, legacy and mismatched replies', async () => {
  const { send, loseReceipt, session, uses } = fixture();
  loseReceipt();
  await client.postMulligan(6, 0);
  const original = client.pendingMulligans(session)!;
  const entry = original[0]!;
  const success = { ok: true, duplicate: true, used: 1, cap: 4 };
  const rejection = { ...entry, ok: false, rejection: 'mulligan-limit', error: 'Limit reached.' };
  const conflict = (value: unknown) => Response.json(value, { status: 409 });
  for (const response of [
    new Response('{'), Response.json(null), Response.json(success),
    Response.json({ ...entry, ...success, hole: 8 }),
    Response.json({ ...entry, ...success, idempotencyKey: 'mul-2-other' }),
    Response.json({ ...entry, ...success, error: 'Failed' }),
    Response.json({ ...entry, ...success, duplicate: 1 }),
    Response.json({ ...entry, ...success, cap: 0 }),
    Response.json({ ...entry, ...success, used: 5 }),
    Response.json({ ...entry, ...success, used: 1.5 }),
    conflict({ ...entry, ok: false, error: 'Bad request.' }),
    conflict({ ...rejection, hole: 5 }), conflict({ ...rejection, idempotencyKey: 'mul-2-other' }),
    conflict({ ...rejection, error: ' ' }), conflict({ ...rejection, duplicate: true }),
    Response.json(rejection, { status: 400 }), Response.json(rejection),
  ]) {
    send.mockResolvedValueOnce(response);
    expect(await client.postMulligan(6, 0, entry.idempotencyKey)).toMatch(/pending/i);
    expect(client.pendingMulligans(session)).toEqual(original);
  }
  expect(await client.postMulligan(6, 0, entry.idempotencyKey)).toBeNull();
  expect(uses()).toHaveLength(1);
  expect(client.pendingMulligans(session)).toEqual([]);
});

it('does not certify the same key for a different hole or team', async () => {
  const { session, join, uses, server, loseReceipt } = fixture();
  loseReceipt();
  await client.postMulligan(4, 0);
  const entry = client.pendingMulligans(session)![0]!;
  for (const [actor, hole] of [[session, 5], [join(1), 4]] as const) {
    const reply = server.useMulligan(session.code, actor.token, { ...entry, hole });
    expect(reply).toMatchObject({ ok: false, status: 409 });
    expect(reply).not.toHaveProperty('rejection');
  }
  expect(await client.postMulligan(4, 0, entry.idempotencyKey)).toBeNull();
  expect(uses()).toHaveLength(1);
});

it('clears only the refused fifth use when a different hole still needs its receipt', async () => {
  const { session, uses, loseReceipt } = fixture();
  loseReceipt();
  await client.postMulligan(1, 0);
  const first = client.pendingMulligans(session);
  for (const hole of [2, 2, 3]) expect(await client.postMulligan(hole, 0)).toBeNull();
  expect(await client.postMulligan(4, 0)).toBe('This team has used its 4 mulligans.');
  expect(client.pendingMulligans(session)).toEqual(first);
  expect(await client.postMulligan(1, 0)).toBeNull();
  expect(uses().map(u => u.hole)).toEqual([1, 2, 2, 3]);
  expect(client.pendingMulligans(session)).toEqual([]);
});
