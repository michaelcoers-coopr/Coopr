import { describe, expect, it } from 'vitest';
import { readCaddieEnv, serveCaddie } from '../src/caddie-host';
import { installEnv, installHeaders } from './install-fixture';

const driver = {
  clubId: 'driver',
  clubLabel: 'Driver',
  metric: 'carry',
  stockYards: 186,
  blended: false,
  dispersionKnown: false,
  p20: 170,
  p80: 200,
  sampleSize: 12,
};

function turn(ip: string, headers: Record<string, string> = {}) {
  return new Request('https://coopr.example/v1/caddie', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip, ...headers },
    body: JSON.stringify({
      transcript: 'What should I hit?',
      context: {
        hole: 1,
        par: 5,
        atTee: true,
        gpsYards: 460,
        profiles: [driver],
        selectedClubId: 'driver',
        selectedClubLabel: 'Driver',
        persona: 'chirpy',
      },
    }),
  });
}

describe('caddie conversation host', () => {
  it('reads the server model key and ignores a public one', () => {
    const env = readCaddieEnv({
      CADDIE_LLM_API_KEY: 'server-key',
      EXPO_PUBLIC_CADDIE_LLM_API_KEY: 'public-key',
    });
    expect(env.CADDIE_LLM_API_KEY).toBe('server-key');
    expect(env.CADDIE_LLM_API_KEY).not.toBe('public-key');
  });

  it('returns a labeled sample reply when no model key is set', async () => {
    let called = false;
    const response = await serveCaddie(turn('203.0.113.40'), {}, async () => {
      called = true;
      throw new Error('no model');
    });
    expect(called).toBe(false);
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain('"mode":"sample"');
    expect(text).toContain('Nobody\'s getting home');
    expect(text).not.toContain('460');
    expect(text).not.toContain('443');
  });

  it('stays in sample mode when a key is present and sample mode is forced', async () => {
    let called = false;
    const response = await serveCaddie(turn('203.0.113.41'), { CADDIE_LLM_API_KEY: 'server-key', CADDIE_MODE: 'sample' }, async () => {
      called = true;
      throw new Error('sample mode still called the model');
    });
    expect(called).toBe(false);
    const text = await response.text();
    expect(text).toContain('"mode":"sample"');
  });

  it('sends null dispersion to the model and does not invent one', async () => {
    let prompt = '';
    const response = await serveCaddie(turn('203.0.113.42', installHeaders()), installEnv({ CADDIE_LLM_API_KEY: 'server-key' }), async (_url, init) => {
      prompt = String(init?.body ?? '');
      const chunk = `data: ${JSON.stringify({ choices: [{ delta: { content: 'Driver, find the short grass.' } }] })}\n\n`;
      return new Response(chunk, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    });
    const sent = JSON.parse(prompt) as { messages: { content: string }[]; max_tokens?: number };
    const context = sent.messages[0]?.content ?? '';
    expect(context).toContain('"dispersionYards":null');
    expect(context).not.toContain('"dispersionYards":30');
    expect(context).not.toContain('"dispersionYards":10');
    const text = await response.text();
    expect(text).toContain('"mode":"live"');
    expect(text).toContain('Driver, find the short grass.');
    expect(sent.max_tokens).toBe(160);
  });
});
