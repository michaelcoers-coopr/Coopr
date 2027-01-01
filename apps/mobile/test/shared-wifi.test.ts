import { afterEach, describe, expect, it, vi } from 'vitest';
import { serveEvent } from '../src/events/serve';
import { createEventStore } from '../src/events/store';
import { allowWindow, resetSpendGuards, windowCount } from '../src/spend-guard';
import { flushOutbox, type OutboxEntry } from '../src/events/outbox';
import { boardAgeLabel, cachedPublicEvent, loadPublicBoard, rememberPublicEvent } from '../src/events/client';
import { issueInstallToken, INSTALL_TOKEN_TTL_MS } from '../src/install-auth';
import { serveCaddie } from '../src/caddie-host';
import { serveInstall } from '../src/install-host';
import { INSTALL_SECRET, installEnv } from './install-fixture';
import { installTokenNeedsRefresh } from '../src/install-client';

afterEach(() => {
  resetSpendGuards();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('shared course wifi', () => {
  it('lets 144 devices on one IP poll and score for 10 minutes with zero refusals', async () => {
    vi.stubEnv('COOPR_EVENT_CREATE_TOKEN', 'organizer-create-token');
    const store = createEventStore();
    const groups = Array.from({ length: 36 }, (_, team) => ({
      name: `Team ${team + 1}`,
      players: Array.from({ length: 4 }, (_, player) => ({
        name: `P${team + 1}-${player + 1}`,
        role: player === 0 ? 'scorer' as const : 'viewer' as const,
      })),
    }));
    const made = store.create({
      name: 'Panthers Golf Classic', charityName: 'Panthers', date: '2027-05-23',
      format: 'scramble', startStyle: 'shotgun', groups, mulliganMax: 4, mulliganScope: 'team',
    });
    if (!made.ok) throw new Error(made.error);
    const guests: { token: string; groupId: string; playerId: string }[] = [];
    for (const group of made.event.groups) {
      for (const player of group.players) {
        const joined = store.join(made.event.code, { groupId: group.id, playerId: player.id });
        if (!joined.ok) throw new Error(joined.error);
        guests.push({ token: joined.token, groupId: group.id, playerId: player.id });
      }
    }
    expect(guests).toHaveLength(144);
    const ip = '203.0.113.144';
    let refusals = 0;
    vi.useFakeTimers();
    const start = Date.now();
    for (let minute = 0; minute < 10; minute += 1) {
      for (let tick = 0; tick < 12; tick += 1) {
        vi.setSystemTime(start + minute * 60_000 + tick * 5_000);
        for (const guest of guests) {
          const board = await serveEvent(new Request(`https://event.test/v1/events/${made.event.code}`, {
            headers: { 'cf-connecting-ip': ip, 'x-coopr-guest': guest.token },
          }), store);
          if (board.status === 429) refusals += 1;
        }
      }
      vi.setSystemTime(start + minute * 60_000 + 1_000);
      for (let team = 0; team < 36; team += 1) {
        const guest = guests[team * 4]!;
        const score = await serveEvent(new Request(`https://event.test/v1/events/${made.event.code}/score`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip, 'x-coopr-guest': guest.token },
          body: JSON.stringify({
            resetVersion: 0, groupId: guest.groupId, playerId: guest.playerId,
            hole: (minute % 18) + 1, strokes: 4, clientSeq: minute + 1, idempotencyKey: `wifi-${team}-${minute}`,
          }),
        }), store);
        if (score.status === 429) refusals += 1;
      }
    }
    expect(refusals).toBe(0);
  }, 60_000);

  it('evicts the oldest rate-limit key instead of wiping every key', () => {
    resetSpendGuards();
    for (let index = 0; index < 3999; index += 1) {
      expect(allowWindow(`flood-${index}`, 1_000, 2, 60_000)).toBe(true);
    }
    expect(allowWindow('keep-me', 1_000, 2, 60_000)).toBe(true);
    expect(allowWindow('keep-me', 1_000, 2, 60_000)).toBe(true);
    expect(allowWindow('flood-new', 1_000, 2, 60_000)).toBe(true);
    expect(windowCount()).toBeLessThanOrEqual(4000);
    expect(allowWindow('keep-me', 1_000, 2, 60_000)).toBe(false);
  });

  it('does not reset a limited key when new keys flood the store', () => {
    resetSpendGuards();
    expect(allowWindow('limited', 1_000, 1, 60_000)).toBe(true);
    expect(allowWindow('limited', 1_000, 1, 60_000)).toBe(false);
    for (let index = 0; index < 5000; index += 1) allowWindow(`reset-flood-${index}`, 1_000, 2, 60_000);
    expect(allowWindow('limited', 1_000, 1, 60_000)).toBe(false);
  });

  it('lets verified players through while a spoofer rotates fake guest values on the same IP', async () => {
    const store = createEventStore();
    const groups = Array.from({ length: 36 }, (_, team) => ({
      name: `Team ${team + 1}`,
      players: Array.from({ length: 4 }, (_, player) => ({
        name: `P${team + 1}-${player + 1}`,
        role: player === 0 ? 'scorer' as const : 'viewer' as const,
      })),
    }));
    const made = store.create({
      name: 'Panthers Golf Classic', charityName: 'Panthers', date: '2027-05-23',
      format: 'scramble', startStyle: 'shotgun', groups, mulliganMax: 4, mulliganScope: 'team',
    });
    if (!made.ok) throw new Error(made.error);
    const guests: string[] = [];
    for (const group of made.event.groups) {
      for (const player of group.players) {
        const joined = store.join(made.event.code, { groupId: group.id, playerId: player.id });
        if (!joined.ok) throw new Error(joined.error);
        guests.push(joined.token);
      }
    }
    const ip = '203.0.113.200';
    for (let index = 0; index < 1200; index += 1) {
      await serveEvent(new Request(`https://event.test/v1/events/${made.event.code}`, {
        headers: { 'cf-connecting-ip': ip, 'x-coopr-guest': `fake-guest-${index}` },
      }), store);
    }
    let refusals = 0;
    for (const token of guests) {
      const board = await serveEvent(new Request(`https://event.test/v1/events/${made.event.code}`, {
        headers: { 'cf-connecting-ip': ip, 'x-coopr-guest': token },
      }), store);
      if (board.status === 429) refusals += 1;
    }
    expect(refusals).toBe(0);
  });
});

describe('cached board and queued scores', () => {
  it('returns the last board with its age after a 429', async () => {
    const event = { code: 'WIFI', name: 'Cached Classic', groups: [], rows: [] };
    const saved: Record<string, string> = {};
    const memory = { getItem: (key: string) => saved[key] ?? null, setItem: (key: string, value: string) => { saved[key] = value; } };
    vi.stubGlobal('localStorage', memory);
    rememberPublicEvent(event as never, memory, Date.now() - 120_000);
    vi.stubEnv('EXPO_PUBLIC_EVENT_ORIGIN', 'https://event.test');
    vi.stubGlobal('fetch', async () => Response.json({ error: 'Too many event requests. Wait a minute.' }, { status: 429 }));
    const loaded = await loadPublicBoard('WIFI');
    expect(loaded.event?.name).toBe('Cached Classic');
    expect(loaded.stale).toBe(true);
    expect(boardAgeLabel(loaded.ageMs)).toContain('minutes ago');
    expect(boardAgeLabel(5_000)).toContain('just now');
    expect(cachedPublicEvent('WIFI', memory)?.name).toBe('Cached Classic');
  });

  it('keeps a queued score pending after a 429 and posts it on the next retry', async () => {
    const entry: OutboxEntry = {
      idempotencyKey: 'retry-429', eventCode: 'WIFI', groupId: 'g', playerId: 'p',
      hole: 1, strokes: 4, clientSeq: 1, status: 'pending', error: null, resetVersion: 0,
    };
    const held = await flushOutbox([entry], async () => ({ status: 429, error: 'Too many event requests. Wait a minute.' }));
    expect(held).toEqual([entry]);
    const sent = await flushOutbox(held, async () => ({ status: 200 }));
    expect(sent).toEqual([]);
  });
});

describe('install token refresh', () => {
  it('asks for a refresh before the 30-day expiry and keeps the verified install id', async () => {
    const now = 1_700_000_000_000;
    const first = await serveInstall(new Request('https://coopr.example/v1/install', {
      method: 'POST', headers: { 'cf-connecting-ip': '203.0.113.9', 'content-type': 'application/json' }, body: '{}',
    }), { COOPR_INSTALL_SECRET: INSTALL_SECRET }, now);
    const issued = await first.json() as { token: string; installId: string };
    expect(installTokenNeedsRefresh(issued.token, now + 10 * 24 * 60 * 60 * 1000)).toBe(false);
    expect(installTokenNeedsRefresh(issued.token, now + 26 * 24 * 60 * 60 * 1000)).toBe(true);
    const refreshed = await serveInstall(new Request('https://coopr.example/v1/install', {
      method: 'POST',
      headers: { 'cf-connecting-ip': '203.0.113.9', authorization: `Bearer ${issued.token}` },
      body: JSON.stringify({ installId: 'f'.repeat(32) }),
    }), { COOPR_INSTALL_SECRET: INSTALL_SECRET }, now + 26 * 24 * 60 * 60 * 1000);
    const next = await refreshed.json() as { token: string; installId: string };
    expect(next.installId).toBe(issued.installId);
    expect(next.token).not.toBe(issued.token);
  });

  it('returns 401 for an expired install token so the phone can refresh', async () => {
    const issuedAt = 1_000;
    const token = issueInstallToken(INSTALL_SECRET, 'a'.repeat(32), issuedAt);
    const response = await serveCaddie(new Request('https://coopr.example/v1/caddie', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'cf-connecting-ip': '203.0.113.10' },
      body: JSON.stringify({ transcript: 'What should I hit?', context: { hole: 1, par: 4, gpsYards: 150 } }),
    }), installEnv({ CADDIE_LLM_API_KEY: 'server-key' }));
    expect(Date.now() - issuedAt).toBeGreaterThan(INSTALL_TOKEN_TTL_MS);
    expect(response.status).toBe(401);
  });

  it('still gives a tokenless Build 14 caller the sample caddie', async () => {
    const response = await serveCaddie(new Request('https://coopr.example/v1/caddie', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.11' },
      body: JSON.stringify({ transcript: 'What should I hit?', context: { hole: 1, par: 4, gpsYards: 150 } }),
    }), installEnv({ CADDIE_LLM_API_KEY: 'server-key' }), async () => {
      throw new Error('tokenless clients must not reach the model');
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('"mode":"sample"');
  });
});
