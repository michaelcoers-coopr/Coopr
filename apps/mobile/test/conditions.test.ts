import { expect, it } from 'vitest';
import {
  buildCaddieDecision, buildTalkContext, calculateDistance, headwindMph, runTalkTool, stockCall,
  type BagNumber, type DistanceInput,
} from '@coopr/engine';
import { checkedAnswer } from '../src/checked-answer';
import { clubCall } from '../src/club-call';
import { cardConditions } from '../src/card-conditions';

const now = 2_000_000;
const scope = { roundId: 'test', courseId: 'fiction', hole: 1, tee: 'A', targetId: '1:card', profileRevision: 'v1' };
const card: DistanceInput = {
  context: 'holeCard', target: { id: scope.targetId, kind: 'hole' }, rawYards: 150, now,
  headwindMph: 0, temperatureF: 75, elevationFeet: 0,
  evidence: {
    raw: { source: 'card' }, wind: { source: 'weather', observedAt: now },
    temperature: { source: 'weather', observedAt: now },
    elevation: { source: 'terrain', targetId: scope.targetId },
  },
};
const bag: BagNumber[] = [140, 143, 148, 150, 152, 160, 165].map(yards => ({
  clubId: String(yards), label: 'Club ' + yards, yards,
  source: yards === 150 ? 'entered' : yards === 165 ? 'estimated' : 'measured',
  metric: yards === 165 ? 'total' : 'carry',
}));
function decide(change: Partial<DistanceInput>, numbers = bag) {
  const distance = calculateDistance({ ...card, ...change });
  if ('error' in distance) throw new Error(distance.error);
  return buildCaddieDecision({ scope, distance, metric: 'carry', profiles: [], numbers });
}
const sky = { available: true, observedAt: now, temperatureF: 75, windMph: 10, windFromDeg: 0 } as const;
const line = { hole: 1, bearingDeg: 0, elevationFt: 0, sky };
it('binds the observation to the card line and keeps zero distinct from unknown', () => {
  const input = cardConditions(line, 1, scope.targetId);
  expect(input.evidence.wind).toMatchObject({ observedAt: now, targetId: scope.targetId });
  expect(decide({ ...input, evidence: { ...input.evidence, raw: { source: 'card' } } }).clubId).toBe('165');
  expect(cardConditions({ ...line, bearingDeg: 180 }, 1, scope.targetId).headwindMph).toBe(-10);
  expect(cardConditions({ ...line, bearingDeg: 90 }, 1, scope.targetId).headwindMph).toBe(0);
  expect(cardConditions(line, 2, scope.targetId)).toMatchObject({
    headwindMph: null, temperatureF: null, elevationFeet: null,
  });
});
it('never fills missing, invalid or out-of-range course conditions with defaults', () => {
  for (const change of [
    { sky: { available: false } }, { elevationFt: 401 }, { bearingDeg: null },
    { bearingDeg: NaN }, { sky: { ...sky, windFromDeg: -1 } }, { sky: { ...sky, windMph: -1 } },
    { sky: { ...sky, windMph: 81 } }, { sky: { ...sky, temperatureF: 131 } },
    { sky: { ...sky, observedAt: null } }, { sky: { ...sky, observedAt: now - 900000 } },
  ] as const) {
    const input = cardConditions({ ...line, ...change }, 1, scope.targetId);
    expect(decide({ ...input, evidence: { ...input.evidence, raw: { source: 'card' } } }))
      .toMatchObject({ clubId: '150', adjustedYards: null });
  }
});
it.each([
  [{temperatureF: 55}, 152.4, '152'], [{temperatureF: 95}, 147.6, '148'],
  [{headwindMph: 10}, 165, '165'], [{headwindMph: -10}, 142.5, '143'],
  [{headwindMph: headwindMph({windMph: 10, windFromDeg: 90, shotBearingDeg: 0})}, 150, '150'],
  [{elevationFeet: 30}, 160, '160'], [{elevationFeet: -30}, 140, '140'],
] as const)('uses the existing complete estimate for %j', (change, expected, id) => {
  const d = decide(change);
  expect(d).toMatchObject({ status: 'preliminary', rawYards: 150, clubId: id, sampleCount: 0, observedBand: null });
  expect(d.adjustedYards).toBeCloseTo(expected);
  expect(d.pick?.reason).toMatch(/estimat/i);
  expect(d.reason).toContain(d.pick!.basis);
});
it('ranks before rounding and never presents the adjusted gap as yards left', () => {
  const d = decide({headwindMph: 0.8}, bag.filter(n => [150,152].includes(n.yards)));
  expect(d.adjustedYards).toBeCloseTo(151.2);
  expect(d.clubId).toBe('152');
    const long = decide({rawYards: 400, headwindMph: 10});
    expect(long.reason).toMatch(/Estimated 440 yd/);
    expect(long.pick?.reason).toMatch(/Estimated 440 yd/);
    expect(long.reason).not.toMatch(/adjusted gap|plays like 40/i);
});
it('falls back to the same stock call for missing, invalid, unbound or unverified conditions', () => {
  const raw = stockCall(bag, 150, true)!;
  for (const change of [
    { temperatureF: null }, { headwindMph: null }, { temperatureF: NaN },
    { headwindMph: Infinity }, { temperatureF: null, headwindMph: null, elevationFeet: null },
    { evidence: { ...card.evidence, elevation: { source: 'terrain', targetId: 'other' } } },
    { evidence: { raw: {source: 'card'} } }, { now: undefined },
  ] satisfies Partial<DistanceInput>[]) {
    const d = decide({headwindMph: 10, ...change});
    expect(d).toMatchObject({clubId: raw.clubId, adjustedYards: null, pick: {basis: raw.basis, aim: raw.aim}});
    expect(d.pick?.reason).toMatch(/unadjusted/i);
  }
});
it('expires at the observation boundary and explains fallback in the pick, speech and talk', () => {
  const fresh = decide({headwindMph: 10, now: now + 899999});
  const stale = decide({headwindMph: 10, now: now + 900000});
  expect(fresh.id).not.toBe(stale.id);
  expect(stale.clubId).toBe('150');
  expect(stale.adjustedYards).toBeNull();
  expect(decide({headwindMph: 10, now: now - 1}).adjustedYards).toBeNull();
  for (const d of [fresh, stale]) {
    const talk = buildTalkContext({decision: d, hole: 1, par: 3, gpsYards: null});
    for (const line of [d.pick?.reason, clubCall(d), checkedAnswer('Why this club?', talk),
      runTalkTool('get_plays_like', {}, talk).line]) {
      expect(line).toMatch(d === fresh ? /estimat.*165/i : /too old to use/i);
    }
    expect(checkedAnswer('Can I clear the water?', talk)).toMatch(/can't confirm clearance/);
  }
  expect(clubCall(fresh)).toContain('estimated total');
  expect(clubCall(decide({elevationFeet: 30}))).toContain('measured carry');
  expect(clubCall(stale)).toContain('entered carry');
});
it('does not promote a card, an unverified GPS fix or a hazard into a verified carry', () => {
  const shot = { context: 'shot', headwindMph: 10 } as const;
  for (const kind of ['manual', 'green', 'hazard'] as const) {
    const d = decide({ ...shot, target: { id: scope.targetId, kind },
      evidence: { ...card.evidence, raw: { source: kind === 'green' ? 'gps' : 'manual', observedAt: now } } });
    expect(d.clubId).toBe(kind === 'manual' ? '165' : null);
    expect(d.reason).not.toMatch(/safe to|will clear|supports this carry/i);
  }
  expect(decide({headwindMph: 10}, []).clubId).toBeNull();
});
it('rejects stale raw GPS even when the caller marks the target verified', () => {
  const distance = calculateDistance({
    ...card, context: 'shot', target: { id: scope.targetId, kind: 'green' },
    evidence: { ...card.evidence, raw: { source: 'gps', observedAt: now - 30000 } },
  });
  if ('error' in distance) throw new Error(distance.error);
  const d = buildCaddieDecision({ scope, distance, metric: 'carry', profiles: [], numbers: bag, gpsTargetVerified: true });
  expect(d).toMatchObject({ clubId: null, rawYards: null, adjustedYards: null });
  expect(d.reason).toMatch(/too old to use/i);
  expect(clubCall(d)).toBeNull();
});
it('keeps the stock shortcut closed for forced carries, including a matching estimated total', () => {
  for (const elapsed of [0, 900000]) {
    const distance = calculateDistance({
      ...card, context: 'shot', headwindMph: 10, now: now + elapsed, target: { id: scope.targetId, kind: 'hazard' },
      evidence: { ...card.evidence, raw: { source: 'manual' } },
    });
    if ('error' in distance) throw new Error(distance.error);
    const d = buildCaddieDecision({
      scope, distance, metric: 'carry', numbers: bag, profiles: [],
      forcedCarry: { geometryVerified: true, currentBallVerified: true, adjustedCarry: distance,
        environment: 'course', swingMode: 'full' },
    });
    expect(d.clubId).toBeNull();
    expect(d.action).toBe('Verify the carry');
    expect(clubCall(d)).toBeNull();
  }
});
