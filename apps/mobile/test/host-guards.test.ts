import { afterEach, describe, expect, it, vi } from 'vitest';
import { serveCaddie } from '../src/caddie-host';
import { serveInstall } from '../src/install-host';
import { serveWeather, clearWeatherCache } from '../src/weatherkit';
import { serveEvent } from '../src/events/serve';
import { createEventStore } from '../src/events/store';
import { resetSpendGuards } from '../src/spend-guard';
import { INSTALL_SECRET, installEnv, installHeaders } from './install-fixture';
import { generateKeyPairSync } from 'node:crypto';

afterEach(() => {
  resetSpendGuards();
  clearWeatherCache();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const driver = {
  clubId: 'driver', clubLabel: 'Driver', metric: 'carry', stockYards: 186, blended: false,
  dispersionKnown: false, p20: 170, p80: 200, sampleSize: 12,
};

function caddieTurn(ip: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request('https://coopr.example/v1/caddie', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip, ...headers },
    body: JSON.stringify(body),
  });
}

const hole = {
  transcript: 'What should I hit?',
  context: { hole: 1, par: 5, atTee: true, gpsYards: 154, profiles: [driver], selectedClubId: 'driver', selectedClubLabel: 'Driver', persona: 'chirpy' },
};

describe('install tokens and paid route guards', () => {
  it('issues a signed install token and rejects a missing secret', async () => {
    const denied = await serveInstall(new Request('https://coopr.example/v1/install', { method: 'POST', headers: { 'cf-connecting-ip': '203.0.113.70' }, body: '{}' }), {});
    expect(denied.status).toBe(503);
    const issued = await serveInstall(new Request('https://coopr.example/v1/install', {
      method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.71' },
      body: JSON.stringify({ installId: 'b'.repeat(32) }),
    }), { COOPR_INSTALL_SECRET: INSTALL_SECRET }, 1_700_000_000_000);
    expect(issued.status).toBe(200);
    const body = await issued.json() as { token: string; installId: string };
    expect(body.installId).toMatch(/^[a-f0-9]{32}$/);
    expect(body.installId).not.toBe('b'.repeat(32));
    expect(body.token.startsWith('v1.')).toBe(true);
    expect(body.token).toContain(body.installId);
    expect(JSON.stringify(body)).not.toContain(INSTALL_SECRET);
  });

  it('keeps a caller without credentials on the sample caddie and never calls the model', async () => {
    let called = false;
    const response = await serveCaddie(caddieTurn('203.0.113.72', hole), installEnv({ CADDIE_LLM_API_KEY: 'server-key' }), async () => {
      called = true;
      throw new Error('model');
    });
    expect(called).toBe(false);
    expect(await response.text()).toContain('"mode":"sample"');
  });

  it('falls back to sample when the model times out', async () => {
    const response = await serveCaddie(
      caddieTurn('203.0.113.73', hole, installHeaders()),
      installEnv({ CADDIE_LLM_API_KEY: 'server-key', CADDIE_MODEL_TIMEOUT_MS: '1000' }),
      (_url, init) => new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      }),
    );
    expect(await response.text()).toContain('"mode":"sample"');
  });

  it('caps oversized turn text before it reaches the model', async () => {
    let prompt = '';
    const long = 'x'.repeat(800);
    await serveCaddie(caddieTurn('203.0.113.74', {
      transcript: 'What should I hit?',
      context: { ...hole.context, cardLine: long, thruLabel: long, turns: [{ role: 'player', text: long }] },
    }, installHeaders()), installEnv({ CADDIE_LLM_API_KEY: 'server-key' }), async (_url, init) => {
      prompt = String(init?.body ?? '');
      const chunk = `data: ${JSON.stringify({ choices: [{ delta: { content: 'Driver, find the short grass.' } }] })}\n\n`;
      return new Response(chunk, { status: 200 });
    });
    expect(prompt).not.toContain(long);
    expect(prompt).toContain('x'.repeat(40));
  });

  it('trips the daily model cap and returns the sample reply', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls += 1;
      const chunk = `data: ${JSON.stringify({ choices: [{ delta: { content: 'Driver, find the short grass.' } }] })}\n\n`;
      return new Response(chunk, { status: 200 });
    };
    const env = installEnv({ CADDIE_LLM_API_KEY: 'server-key', CADDIE_DAILY_MODEL_CAP: '1' });
    const first = await serveCaddie(caddieTurn('203.0.113.75', hole, installHeaders()), env, fetchImpl);
    expect(await first.text()).toContain('"mode":"live"');
    const second = await serveCaddie(caddieTurn('203.0.113.76', hole, installHeaders()), env, fetchImpl);
    expect(await second.text()).toContain('"mode":"sample"');
    expect(calls).toBe(1);
    expect(warn.mock.calls.some((call) => String(call[0]).includes('caddie-model'))).toBe(true);
  });

  it('does not call WeatherKit without a verified install token', async () => {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const provider = vi.fn();
    const env = {
      WEATHERKIT_KEY_ID: 'TESTKEY123', WEATHERKIT_TEAM_ID: 'TEAMID1234', WEATHERKIT_SERVICE_ID: 'app.coopr.weather',
      WEATHERKIT_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      COOPR_INSTALL_SECRET: INSTALL_SECRET,
    };
    const response = await serveWeather(new Request('https://coopr.example/v1/weather?lat=47.32&lon=-122.2'), env, provider, 2_000);
    expect(await response.json()).toEqual({ available: false, reason: 'Weather is unavailable.' });
    expect(provider).not.toHaveBeenCalled();
  });

  it('trips the daily weather cap and returns unavailable without a provider call', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    let calls = 0;
    const fetchImpl: typeof fetch = async (input) => {
      calls += 1;
      if (String(input).includes('/attribution/')) return Response.json({ legalPage: 'https://weatherkit.apple.com/legal-attribution.html' });
      return Response.json({ currentWeather: { temperature: 10, windSpeed: 8, windDirection: 180 } });
    };
    const env = {
      WEATHERKIT_KEY_ID: 'TESTKEY123', WEATHERKIT_TEAM_ID: 'TEAMID1234', WEATHERKIT_SERVICE_ID: 'app.coopr.weather',
      WEATHERKIT_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      COOPR_INSTALL_SECRET: INSTALL_SECRET, WEATHER_DAILY_LOOKUP_CAP: '1',
    };
    const first = await serveWeather(new Request('https://coopr.example/v1/weather?lat=10&lon=10', { headers: installHeaders(3_000) }), env, fetchImpl, 3_000);
    expect((await first.json() as { available: boolean }).available).toBe(true);
    const second = await serveWeather(new Request('https://coopr.example/v1/weather?lat=11&lon=11', { headers: installHeaders(3_000) }), env, fetchImpl, 3_000);
    expect(await second.json()).toEqual({ available: false, reason: 'Weather is unavailable.' });
    expect(calls).toBe(2);
    expect(warn.mock.calls.some((call) => String(call[0]).includes('weather-lookup'))).toBe(true);
  });
});

describe('event creation gate', () => {
  const input = {
    name: 'River Day', charityName: 'River Fund', date: '2026-06-14', format: 'scramble', startStyle: 'shotgun',
    groups: [{ name: 'Cedar', players: [{ name: 'Casey', role: 'scorer' }] }],
  };

  it('refuses event creation without the organizer create token', async () => {
    vi.stubEnv('COOPR_EVENT_CREATE_TOKEN', 'organizer-create-token');
    const store = createEventStore();
    const denied = await serveEvent(new Request('https://event.test/v1/events', {
      method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.80' },
      body: JSON.stringify(input),
    }), store);
    expect(denied.status).toBe(401);
    expect(store.snapshot()).toHaveLength(0);
  });

  it('creates an event for an organizer and keeps the four mulligan Panthers rule', async () => {
    vi.stubEnv('COOPR_EVENT_CREATE_TOKEN', 'organizer-create-token');
    const store = createEventStore();
    const created = await serveEvent(new Request('https://event.test/v1/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer organizer-create-token', 'cf-connecting-ip': '203.0.113.81' },
      body: JSON.stringify(input),
    }), store);
    expect(created.status).toBe(201);
    const panthers = await serveEvent(new Request('https://event.test/v1/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer organizer-create-token', 'cf-connecting-ip': '203.0.113.82' },
      body: JSON.stringify({ ...input, name: 'Panthers Classic', mulliganMax: 5, mulliganScope: 'team' }),
    }), store);
    expect(panthers.status).toBe(400);
    expect(await panthers.json()).toMatchObject({ error: 'Panthers allows four mulligans per team.' });
  });

  it('caps an oversized roster paste', async () => {
    vi.stubEnv('COOPR_EVENT_CREATE_TOKEN', 'organizer-create-token');
    const store = createEventStore();
    const created = store.create(input);
    if (!created.ok) throw new Error(created.error);
    const response = await serveEvent(new Request(`https://event.test/v1/events/${created.event.code}/roster`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-coopr-organizer': created.organizerToken, 'cf-connecting-ip': '203.0.113.83' },
      body: JSON.stringify({ csv: 'A'.repeat(40_000) }),
    }), store);
    expect(response.status).toBe(413);
  });
});
