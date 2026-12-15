import { afterEach, expect, it, vi } from 'vitest';
import { browserGrant } from '@coopr/engine';
import { serveCaddie } from '../src/caddie-host';
import { serveExtract } from '../src/extract-host';
import { GET } from '../app/v1/weather+api';

const origin = 'https://coopr.example';
afterEach(() => vi.unstubAllEnvs());
it('allows only complete HTTPS origins and supported preflights', () => {
  for (const value of ['', 'null', '*', 'http://coopr.example', origin + '.other', origin + '/']) {
    expect(browserGrant(value, 'POST', origin + ',*')).toBeNull();
  }
  expect(browserGrant(origin, 'POST', undefined)).toBeNull();
  expect(browserGrant(origin, 'POST', origin, 'PUT')).toBeNull();
  expect(browserGrant(origin, 'POST', origin, 'POST', 'x-other')).toBeNull();
  expect(browserGrant(undefined, 'POST', origin)).not.toHaveProperty('access-control-allow-origin');
});
it.each([serveCaddie, serveExtract, GET])('checks the origin before processing and on errors', async handler => {
  vi.stubEnv('COOPR_BROWSER_ORIGINS', origin);
  const call = (method: string, value: string) => handler(new Request('https://api.example', { method, headers: { origin: value } }));
  const pre = await call('OPTIONS', origin);
  expect(pre.status).toBe(204);
  expect(pre.headers.get('access-control-allow-origin')).toBe(origin);
  expect(pre.headers.get('vary')).toContain('Origin');
  expect((await call('GET', origin)).headers.get('access-control-allow-origin')).toBe(origin);
  const denied = await call('POST', 'null');
  expect(denied.status).toBe(403);
  expect(denied.headers.has('access-control-allow-origin')).toBe(false);
});
