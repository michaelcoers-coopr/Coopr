import { afterEach, expect, it, vi } from 'vitest';
import { buildCaddieDecision, buildTalkContext } from '@coopr/engine';
import { requestTalk } from '../src/talk-client';
import { serveCaddie } from '../src/caddie-host';

afterEach(() => vi.unstubAllGlobals());
it('uses the checked card locally even if a remote caddie is configured', async () => {
  const fetch = vi.fn(() => { throw new Error('Must not ask a model to replace a checked decision'); });
  vi.stubGlobal('fetch', fetch);
  const decision = buildCaddieDecision({ scope: { roundId: 'r', courseId: 'c', hole: 1, tee: 'white', targetId: 'unknown', profileRevision: '1' }, distance: null, metric: 'carry', profiles: [] });
  const reply = await requestTalk('What should I hit?', buildTalkContext({ hole: 1, par: 4, gpsYards: null, decision }));
  expect(reply.mode).toBe('deterministic'); expect(reply.line).toContain(decision.action); expect(fetch).not.toHaveBeenCalled();
});
it.each(['distance_only', 'devices_prohibited', 'malformed'])('keeps posted %s policy out of the hosted model', async mode => {
  const fetch = vi.fn(() => { throw new Error('Restricted requests must stay local'); });
  const response = await serveCaddie(new Request('https://test/v1/caddie', { method: 'POST', headers: { 'cf-connecting-ip': `policy-${mode}` },
    body: JSON.stringify({ transcript: 'Which club?', context: { hole: 1, par: 4, gpsYards: 154, headwindMph: 0, elevationFeet: 0, temperatureF: 75, policy: { mode, competitive: true, confirmed: true } } }) }), { CADDIE_LLM_API_KEY: 'test-key' }, fetch);
  expect(await response.text()).toContain('"mode":"deterministic"'); expect(fetch).not.toHaveBeenCalled();
});
