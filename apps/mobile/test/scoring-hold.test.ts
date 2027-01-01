import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { createEventStore } from '../src/events/store';
import { serveEvent } from '../src/events/serve';
import * as client from '../src/events/client';

import NewEvent from '../app/event/new';
import ManageEvent from '../app/event/manage';
import EventRound from '../app/event/round';

const route = vi.hoisted(() => ({ code: '', focus: undefined as undefined | (() => void) }));
vi.mock('expo-router', () => ({
  useLocalSearchParams: () => route,
  Stack: { Screen: 'Screen' },
  router: { replace: vi.fn() },
  useFocusEffect: (cb: () => void) => { route.focus = cb; },
}));
vi.mock('react-native', () => ({ TextInput: 'Input', View: 'View', Text: 'Text', Pressable: 'Pressable' }));
vi.mock('@coopr/tokens', () => ({ font: { family: 'Mock' }, touch: 56 }));
vi.mock('../src/events/courses', () => ({ searchCourses: () => [], courseByKey: () => undefined, courses: [] }));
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

const queued = (disk: client.StorageLike) => JSON.parse(disk.getItem(client.OUTBOX_KEY) ?? '[]');
const reload = async () => { vi.resetModules(); return import('../src/events/client'); };

async function ui(component: unknown, code: string, run: (u: {
  by: (label: string) => { props: { onChangeText: (value: string) => void; value: string; onPress: () => void } };
  tap: (label: string) => Promise<void>;
  edit: (label: string, value: string) => Promise<void>;
  labels: () => string[];
  tree: ReactTestRenderer;
}) => Promise<void>) {
  route.code = code;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(createElement(component as never)); });
  const by = (label: string) => tree.root.findByProps({ accessibilityLabel: label });
  const tap = async (label: string) => act(async () => {
    tree.root.findAllByProps({ label }).find(n => typeof n.type === 'string')!.props.onPress();
  });
  const edit = async (label: string, value: string) => act(async () => { by(label).props.onChangeText(value); });
  const labels = () => tree.root.findAll(n => typeof n.type === 'string' && !!n.props.label).map(n => n.props.label as string);
  try { await run({ by, tap, edit, labels, tree }); }
  finally { await act(async () => tree.unmount()); }
}

for (const format of ['scramble', 'stroke'] as const) describe('hold ' + format, () => {
  for (const scope of ['team', 'player'] as const) {
    it('New Event keeps an entered mulligan allowance of zero for ' + scope, async () => {
      const x = fixture(format);
      vi.stubEnv('COOPR_EVENT_CREATE_TOKEN', 'organizer-create-token');
      await ui(NewEvent, x.code, async ({ edit, tap }) => {
        await edit('Organizer create token', 'organizer-create-token');
        await edit('Event name', 'Fictional Zero');
        await edit('Charity name', 'Example');
        await edit('Scorer in group 1', 'One');
        await edit('Mulligan limit', '0');
        await tap(format === 'scramble' ? 'Scramble' : 'Stroke play');
        await tap(scope === 'team' ? 'Per team' : 'Per player');
        await tap('Create event');
        expect(x.send.mock.calls.length).toBeGreaterThan(0);
        const req = JSON.parse(String(x.send.mock.calls[0]![1]!.body));
        const made = x.server.snapshot().find(s => s.name === 'Fictional Zero');
        expect(made).toBeTruthy();
        expect([req.format, req.mulliganScope, req.mulliganMax, made!.mulliganMax]).toEqual([format, scope, 0, 0]);
        const g = made!.groups[0]!;
        const joined = x.server.join(made!.code, { groupId: g.id, playerId: g.players[0]!.id });
        if (!joined.ok) throw Error('join');
        expect(x.server.useMulligan(made!.code, joined.token, { hole: 1, idempotencyKey: 'new-zero-use', resetVersion: 0 }).ok).toBe(false);
      });
    });
  }

  it('a delayed Manage Event refresh cannot restore a saved zero cap', async () => {
    const x = fixture(format);
    client.saveOrganizerToken(x.code, x.admin);
    let release!: () => void, arrived!: () => void;
    const wait = new Promise<void>(r => { release = r; });
    const ready = new Promise<void>(r => { arrived = r; });
    x.send.mockImplementationOnce(x.post).mockImplementationOnce(async (u, i) => {
      const res = await x.post(u, i);
      arrived();
      await wait;
      return res;
    });
    await ui(ManageEvent, x.code, async ({ by, edit, tap }) => {
      await ready;
      await edit('Mulligan limit', '0');
      await tap('Save rules');
      expect(x.server.publicView(x.code)!.mulliganMax).toBe(0);
      expect(by('Mulligan limit').props.value).toBe('0');
      await act(async () => { release(); });
      expect(by('Mulligan limit').props.value).toBe('0');
      await tap('Share the rank');
      await tap('Save rules');
      await client.postMulligan(1, 0);
      expect(x.server.publicView(x.code)!.mulliganMax).toBe(0);
      expect(x.uses()).toHaveLength(0);
    });
  });

  it('an unsaved draft stays on its hole when a poll advances the card', async () => {
    const x = fixture(format);
    client.rememberPublicEvent(x.server.publicView(x.code)!);
    await ui(EventRound, x.code, async ({ by, tap, labels }) => {
      let cleanup: undefined | (() => void);
      let tick: undefined | (() => void);
      vi.stubGlobal('setInterval', (cb: () => void) => { tick = cb; return 0; });
      vi.stubGlobal('clearInterval', () => {});
      await act(async () => { cleanup = route.focus?.() as undefined | (() => void); });
      const save = () => labels().find(s => s.startsWith('Save '))!;
      await act(async () => { by('Add stroke').props.onPress(); });
      await act(async () => { by('Add stroke').props.onPress(); });
      const initial = save();
      const draft = Number(initial.split(' ')[1]);
      expect(initial.endsWith('hole 1')).toBe(true);
      expect(x.server.applyScore(x.code, { guest: null, organizer: x.admin }, { ...x.body, hole: 1, strokes: 4 }).ok).toBe(true);
      try {
        await act(async () => { tick?.(); });
        const after = save();
        expect(after.includes('hole 2')).toBe(true);
        expect(after.includes('Save ' + draft + ' ')).toBe(false);
        await tap(after);
        const scores = x.server.snapshot()[0]!.scores.map(v => [v.hole, v.strokes]);
        expect(scores.some(([hole, strokes]) => hole === 2 && strokes === draft)).toBe(false);
        expect(scores).toEqual(expect.arrayContaining([[1, 4]]));
      } finally { cleanup?.(); }
    });
  });

  it('an impossible million-use receipt cannot release a live mulligan key', async () => {
    const x = fixture(format);
    x.lose();
    await client.postMulligan(16, 0);
    const entry = x.pending()[0]!;
    x.send.mockResolvedValueOnce(Response.json({
      ...entry, final: true, eventCode: x.code, groupId: x.group.id, scorerId: x.session.playerId,
      ok: true, used: 1_000_000, cap: 1_000_000, duplicate: true,
    }));
    await client.postMulligan(16, 0, entry.idempotencyKey);
    expect(x.pending()).toEqual([entry]);
    const again = await reload();
    await again.postMulligan(16, 0);
    expect(x.uses()).toHaveLength(1);
    expect(new Set(x.uses().map(m => m.idempotencyKey)).size).toBe(1);
  });

  it('a genuine counted receipt still releases its key after a reduced later cap', async () => {
    const x = fixture(format);
    expect(await client.postMulligan(3, 0)).toBeNull();
    expect(x.pending()).toEqual([]);
    x.server.update(x.code, x.admin, { mulliganMax: 1 });
    expect(x.uses()[0]?.counted).toEqual({ used: 1, cap: 4 });
  });

  it('a damaged group id cannot append an unreadable score or charge a hidden mulligan', async () => {
    const x = fixture(format);
    const valid = client.queueEventScore(9, 4, x.disk, undefined, 0)!;
    client.saveSession({ ...x.session, groupId: null as unknown as string });
    expect(client.queueEventScore(10, 3, x.disk, undefined, 0)).toBeNull();
    expect(queued(x.disk)).toEqual([valid]);
    client.saveSession(x.session);
    await (await reload()).flushEventOutbox(x.disk);
    expect(x.server.snapshot()[0]!.scores.some(s => s.idempotencyKey === valid.idempotencyKey)).toBe(true);

    client.saveSession({ ...x.session, groupId: undefined as unknown as string });
    await client.postMulligan(6, 0);
    expect(x.send.mock.calls.filter(([url]) => String(url).endsWith('/mulligan'))).toHaveLength(0);
    client.saveSession(x.session);
    const restored = await reload();
    expect(restored.pendingMulligans(x.session)).toEqual([]);
    await restored.postMulligan(6, 0);
    expect(x.uses()).toHaveLength(1);
  });
});

it('stroke UI cannot post a selected teammate score to self when the session has no format', async () => {
  const x = fixture('stroke');
  client.saveSession({ ...x.session, format: undefined as unknown as 'stroke' });
  client.rememberPublicEvent(x.server.publicView(x.code)!);
  await ui(EventRound, x.code, async ({ tap, labels }) => {
    expect(labels()).toContain('Two');
    await tap('Two');
    await tap(labels().find(s => s.startsWith('Save '))!);
    await client.flushEventOutbox(x.disk);
    expect(x.server.snapshot()[0]!.scores).toEqual([]);
    expect(queued(x.disk)).toEqual([]);
  });
});
