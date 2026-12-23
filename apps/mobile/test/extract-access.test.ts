import { expect, it, vi } from 'vitest';
import { extractAuthorized, handleExtractBuffer, handleExtractRequest } from '@coopr/engine/extract-http';
import { serveExtract } from '../src/extract-host';

it('fails closed before reading photos and wipes received bytes without a provider call', async () => {
  const credential = crypto.randomUUID();
  const fetchImpl = vi.fn();
  for (const [value, header] of [[undefined, null], ['', null], [' ', 'Bearer  '],
    [credential, null], [credential, 'Bearer invalid'], [credential, credential]] as const) {
    const env = { EXTRACT_TOKEN: value, EXTRACT_MODE: 'live', COOPR_VISION_API_KEY: crypto.randomUUID() };
    const req = new Request('https://app.example/v1/extract', { method: 'POST', body: '{}',
      headers: header ? { authorization: header } : {} });
    expect((await serveExtract(req, env)).status).toBe(401);
    expect(req.bodyUsed).toBe(false);
    const bytes = new Uint8Array([1,2,3]);
    expect((await handleExtractBuffer(bytes, header, env, fetchImpl)).status).toBe(401);
    expect([...bytes]).toEqual([0,0,0]);
    expect((await handleExtractRequest({ authorization: header, env, payload: {}, fetchImpl })).status).toBe(401);
  }
  expect(fetchImpl).not.toHaveBeenCalled();
});

it('accepts only an exact bearer match, including for unequal byte lengths', () => {
  const env = { EXTRACT_TOKEN: crypto.randomUUID() };
  const valid = 'Bearer ' + env.EXTRACT_TOKEN;
  expect(extractAuthorized(valid, env)).toBe(true);
  for (const header of [valid.slice(0, -1), valid + 'a', 'Bearer !' + valid.slice(8),
    valid.slice(0, -1) + '!', valid + 'é', valid.toUpperCase(), '', null]) {
    expect(extractAuthorized(header, env)).toBe(false);
  }
});

it('keeps server-only photo handling out of the mobile engine entry point', async () => {
  const client = await import('@coopr/engine');
  expect(client).not.toHaveProperty('extractAuthorized');
  expect(client).not.toHaveProperty('handleExtractBuffer');
});
