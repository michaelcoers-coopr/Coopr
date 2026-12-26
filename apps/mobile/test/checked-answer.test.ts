import { afterEach, expect, it, vi } from 'vitest';
import { buildCaddieDecision, buildTalkContext, type CaddieDecision, type RoundAdvicePolicy } from '@coopr/engine';
import { requestTalk } from '../src/talk-client';
import { checkedAnswer } from '../src/checked-answer';
import type { StationSky } from '../src/station-weather';

const base = buildCaddieDecision({
  scope: { courseId: 'auburn', roundId: 'a', hole: 2, tee: 'white', targetId: 'manual', profileRevision: '1' },
  distance: null,
  metric: 'carry',
  profiles: [],
});
const measured: CaddieDecision = {
  ...base,
  clubId: 'i7',
  clubLabel: '7i · Manufacturer',
  sampleCount: 12,
  status: 'preliminary',
  rawYards: 147,
  action: '7i',
  observedBand: { metric: 'carry', p20: 139, p50: 145, p80: 148 },
};
const context = (decision: CaddieDecision = measured, policy?: RoundAdvicePolicy) =>
  buildTalkContext({ hole: 2, par: 4, gpsYards: 600, decision, scoreStrokes: 4, policy });
const station: StationSky = {
  available: true,
  station: 'KSEA',
  observedAt: Date.now() - 120000,
  windMph: 10,
  windFromDeg: 270,
  windGustMph: null,
  temperatureF: 53,
  precipInPerHour: null,
  condition: null,
  attribution: { name: 'NWS', legalUrl: 'https://www.weather.gov/' },
};
afterEach(() => vi.unstubAllGlobals());

it('uses only the checked target and its own measured history without a network request', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const pick = await requestTalk("What's the play?", context());
  expect(pick.line).toContain('147 yards before adjustments');
  expect(pick.line).toContain('lean toward your 7i');
  expect(pick.line).not.toMatch(/600|Manufacturer/);
  const reason = await requestTalk('Why that club?', context());
  expect(reason.line).toMatch(/145 yards over 12 shots.*139 to 148 yards.*tentative/);
  expect(reason.tools).toEqual([]);
  expect(fetch).not.toHaveBeenCalled();
});
it('never invents a spread, a safe carry or a replacement wedge', () => {
  const solo = context({ ...measured, observedBand: null, sampleCount: 1 });
  expect(checkedAnswer('Club pick', solo)).toContain('only have one shot');
  expect(checkedAnswer('Can I clear the water?', solo)).toContain("can't confirm clearance");
  expect(
    checkedAnswer(
      'Why?',
      context({ ...measured, reason: 'Measured sample supports this carry; not guaranteed.' }),
    ),
  ).toBeNull();
  expect(checkedAnswer('Club pick', context({ ...measured, sampleCount: 0 }))).toBeNull();
  expect(checkedAnswer('Why?', context({ ...measured, scope: { ...base.scope, hole: 3 } }))).toBeNull();
});
it('ignores legacy mode and preserves score commands', async () => {
  for (const mode of ['distance_only', 'devices_prohibited'] as const) {
    const c = context(measured, { mode, competitive: true, confirmed: true });
    for (const q of ['Why that club?', 'Wind check', 'My score', 'Club pick']) {
      expect(checkedAnswer(q,c,station)).toEqual(checkedAnswer(q,context(measured),station));
      expect((await requestTalk(q,c,station)).line).toEqual((await requestTalk(q,context(measured),station)).line);
    }
  }
  expect((await requestTalk('My score', context())).line).toBe('You have 4 strokes on hole 2.');
  expect((await requestTalk('Next hole', context())).tools[0]?.action?.tool).toBe('next_hole');
});
it('speaks only fresh station observations and cannot infer a wind adjustment', () => {
  expect(checkedAnswer("What's the wind doing?", context(), station)).toContain(
    'nearby station reported 10 mph from the west',
  );
  for (const observedAt of [Date.now() - 91 * 60000, Date.now() + 90000, NaN]) {
    expect(checkedAnswer('Wind check', context(), { ...station, observedAt })).toContain(
      "don't have a recent wind reading",
    );
  }
});
