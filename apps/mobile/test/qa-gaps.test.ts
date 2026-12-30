import { expect, it } from 'vitest';
import {
  buildCaddieDecision, buildTalkContext, calculateDistance, parseAsk,
  type BagNumber, type DistanceInput,
} from '@coopr/engine';
import { requestTalk } from '../src/talk-client';
import { cardConditions } from '../src/card-conditions';
import { clubCall } from '../src/club-call';

const now = 2_000_000;
const scope = { roundId: 'test', courseId: 'auburn', hole: 1, tee: 'white', targetId: '1:card', profileRevision: 'v1' };
const bag: BagNumber[] = [
  { clubId: '150', label: 'Club 150', yards: 150, source: 'entered', metric: 'carry' },
  { clubId: '165', label: 'Club 165', yards: 165, source: 'estimated', metric: 'total' },
  { clubId: 'driver', label: 'Driver', yards: 210, source: 'measured', metric: 'carry' },
];
const card: DistanceInput = {
  context: 'holeCard', target: { id: scope.targetId, kind: 'hole' }, rawYards: 150, now,
  headwindMph: 10, temperatureF: 75, elevationFeet: 0,
  evidence: {
    raw: { source: 'card' },
    wind: { source: 'weather', observedAt: now, targetId: scope.targetId },
    temperature: { source: 'weather', observedAt: now },
    elevation: { source: 'terrain', targetId: scope.targetId },
  },
};
function decide(change: Partial<DistanceInput> = {}, hole = scope) {
  const distance = calculateDistance({ ...card, ...change });
  if ('error' in distance) throw new Error(distance.error);
  return buildCaddieDecision({ scope: hole, distance, metric: 'carry', profiles: [], numbers: bag });
}
const ctx = () => buildTalkContext({ decision: decide(), hole: 1, par: 4, gpsYards: null });
const warn = /can't confirm clearance/i;
const club = /Club 165|Green center|Tee plan/i;

it.each([
  'Can I make it across?',
  'Will I make it across?',
  'Can I fly it across?',
  'Will it go across?',
  'Is it too far to carry?',
])('warns when a first question asks whether the shot gets over or across: %s', async (q) => {
  const reply = await requestTalk(q, ctx());
  expect(reply.line).toMatch(warn);
  expect(reply.line).not.toMatch(club);
});

it.each(['Can I reach it?', 'Could I bomb driver?', 'Should I send the 3 wood?'])(
  'keeps a normal club answer when no hazard is the subject: %s',
  async (q) => {
    const reply = await requestTalk(q, ctx());
    expect(reply.line).not.toMatch(warn);
    expect(reply.line).toMatch(club);
  },
);

it.each(['Can I reach it?', 'Could I bomb driver?', 'Should I send the 3 wood?', 'Rip the 7 iron?', 'Send driver?'])(
  'keeps the clearance warning for a slang follow-up after a hazard question: %s',
  async (q) => {
    const reply = await requestTalk(q, ctx(), undefined, true);
    expect(reply.line).toMatch(warn);
    expect(reply.line).not.toMatch(club);
  },
);

it.each([
  'How far to the front edge?',
  'How far to the right side of the green?',
  'Where is the water?',
  'How far is the bunker?',
  'Is there water on this hole?',
])('does not treat a location or green-edge question as clearance: %s', async (q) => {
  const reply = await requestTalk(q, ctx());
  expect(reply.line).not.toMatch(warn);
  expect(reply.line).toMatch(/does not have|do not have|don't have/i);
  expect(reply.line).not.toMatch(/\b\d+\s*(?:yd|yards)\b/i);
  expect(reply.line).not.toMatch(/\bno water\b|\bno bunker\b|nothing mapped/i);
});

it.each([
  'Ninety yards to the pin, what club?',
  'Which club for one twenty?',
  'What club for a hundred and twenty yards?',
])('does not reuse the old plan when the spoken target is in words: %s', async (q) => {
  const reply = await requestTalk(q, ctx());
  expect(reply.line).not.toMatch(club);
  expect(reply.line).toMatch(/will not reuse the previous plan/i);
  expect(reply.offerYards).toBeGreaterThan(0);
});

it.each([
  ['three wood', null],
  ['seven iron', null],
  ['fifty four degree', null],
  ['one', null],
  ['for the pin', null],
  ['to the green', null],
] as const)('does not read %s as a yardage', async (spoken, expected) => {
  expect((await parseAsk(spoken)).distanceYards).toBe(expected);
});

it('reads spoken yardages in words', async () => {
  expect((await parseAsk('Ninety yards to the pin, what club?')).distanceYards).toBe(90);
  expect((await parseAsk('Which club for one twenty?')).distanceYards).toBe(120);
  expect((await parseAsk('What club for a hundred and twenty yards?')).distanceYards).toBe(120);
});

function stationCard(ageMin: number, elevationFt: number | null, courseId: string) {
  const sky = {
    available: true as const, observedAt: now - ageMin * 60_000, temperatureF: 75, windMph: 10, windFromDeg: 0, station: 'KSEA', reading: 'station' as const,
  };
  const input = cardConditions({ hole: 1, bearingDeg: 0, elevationFt, sky }, 1, scope.targetId);
  const distance = calculateDistance({
    ...input, rawYards: 150, now, context: 'holeCard', target: { id: scope.targetId, kind: 'hole' },
    evidence: { ...input.evidence, raw: { source: 'card' } },
  });
  if ('error' in distance) throw new Error(distance.error);
  return buildCaddieDecision({
    scope: { ...scope, courseId }, distance, metric: 'carry', profiles: [], numbers: bag,
  });
}

it.each([
  ['auburn', 10, true],
  ['auburn', 40, true],
  ['auburn', 60, true],
  ['auburn', 61, false],
  ['auburn', 90, false],
  ['high-cedars', 10, true],
  ['high-cedars', 40, true],
  ['high-cedars', 60, true],
  ['high-cedars', 61, false],
  ['high-cedars', 90, false],
] as const)('station weather on %s at %i min adjusted=%s', async (courseId, age, adjusted) => {
  const elevation = courseId === 'high-cedars' ? null : 0;
  const d = stationCard(age, elevation, courseId);
  const talk = buildTalkContext({ decision: d, hole: 1, par: 4, gpsYards: null });
  const ask = await requestTalk('Why this club?', talk);
  const hear = clubCall(d);
  if (adjusted) {
    expect(d.adjustedYards).not.toBeNull();
    for (const line of [d.pick?.reason, d.reason, hear, ask.line]) {
      expect(line).toMatch(new RegExp(`Wind reading ${age} min old`));
      expect(line).not.toMatch(/Observation is stale|dated in the future/i);
      if (courseId === 'high-cedars') expect(line).toMatch(/Slope not included/);
    }
    expect(hear).toContain(d.clubLabel!);
  } else {
    expect(d.adjustedYards).toBeNull();
    for (const line of [d.pick?.reason, d.reason, hear, ask.line]) {
      expect(line).toMatch(/too old to use/i);
      expect(line).not.toMatch(/Observation is stale|dated in the future/i);
    }
  }
});

it('keeps the live weather limit and refuses future, missing, wrong-hole and out-of-range inputs', () => {
  const live = cardConditions({
    hole: 1, bearingDeg: 0, elevationFt: 0,
    sky: { available: true, observedAt: now - 15 * 60_000, temperatureF: 75, windMph: 10, windFromDeg: 0 },
  }, 1, scope.targetId);
  const liveDistance = calculateDistance({
    ...live, rawYards: 150, now, context: 'holeCard', target: { id: scope.targetId, kind: 'hole' },
    evidence: { ...live.evidence, raw: { source: 'card' } },
  });
  if ('error' in liveDistance) throw new Error(liveDistance.error);
  expect(buildCaddieDecision({ scope, distance: liveDistance, metric: 'carry', profiles: [], numbers: bag }).adjustedYards).toBeNull();

  for (const sky of [
    { available: true as const, observedAt: now + 1, temperatureF: 75, windMph: 10, windFromDeg: 0, station: 'KSEA', reading: 'station' as const },
    { available: true as const, observedAt: null, temperatureF: 75, windMph: 10, windFromDeg: 0, station: 'KSEA', reading: 'station' as const },
    { available: true as const, observedAt: now, temperatureF: 200, windMph: 10, windFromDeg: 0, station: 'KSEA', reading: 'station' as const },
  ]) {
    const input = cardConditions({ hole: 1, bearingDeg: 0, elevationFt: 0, sky }, 1, scope.targetId);
    const distance = calculateDistance({
      ...input, rawYards: 150, now, context: 'holeCard', target: { id: scope.targetId, kind: 'hole' },
      evidence: { ...input.evidence, raw: { source: 'card' } },
    });
    if ('error' in distance) throw new Error(distance.error);
    expect(buildCaddieDecision({ scope, distance, metric: 'carry', profiles: [], numbers: bag }).adjustedYards).toBeNull();
  }
  const wrongHole = cardConditions({
    hole: 2, bearingDeg: 0, elevationFt: 0,
    sky: { available: true, observedAt: now, temperatureF: 75, windMph: 10, windFromDeg: 0, station: 'KSEA' },
  }, 1, scope.targetId);
  expect(wrongHole.elevationFeet).toBeNull();
});

it.each([
  'Is it carryable?', 'Can I pipe driver over it?', 'Can I bomb it across?',
])('warns on a clearance ask built from meaning, not a saved sentence: %s', async (q) => {
  expect((await requestTalk(q, ctx())).line).toMatch(warn);
});

it('keeps the carry warning after a hazard question when the golfer asks to lay up', async () => {
  const reply = await requestTalk('Should I lay up?', ctx(), undefined, true);
  expect(reply.line).toMatch(warn);
});

it.each([
  'Where are the bunkers?', 'How far to the pond?', 'Is the water left or right?',
  'How far away is the creek?', 'Where is the bunker on this hole?', 'Any hazards up ahead?',
  'How far to the front edge of the green?', 'How far is the back edge?',
  'What is the carry to the front edge of the green?', 'How far do I need to carry it to the green?',
  'Distance to the front of the green?',
])('answers a location ask without a clearance warning or an invented hazard: %s', async (q) => {
  const reply = await requestTalk(q, ctx());
  expect(reply.line).not.toMatch(warn);
  expect(reply.line).toMatch(/does not have|yards on the card/i);
  expect(reply.line).not.toMatch(/\bno water\b|\bno bunker\b/i);
});

it('offers the golfer number instead of reusing the old plan', async () => {
  for (const q of ['90 yards to the pin, what club?', 'Club for 120 yards?', 'Which club for one twenty?']) {
    const reply = await requestTalk(q, ctx());
    expect(reply.line).not.toMatch(club);
    expect(reply.offerYards).toBeGreaterThan(0);
    expect(reply.line).toMatch(/your number/i);
  }
});

it('does not let a station field on hosted weather grant the longer limit', () => {
  const input = cardConditions({
    hole: 1, bearingDeg: 0, elevationFt: 0,
    sky: { available: true, observedAt: now - 40 * 60_000, temperatureF: 75, windMph: 10, windFromDeg: 0, station: 'KSEA', reading: 'hosted' },
  }, 1, scope.targetId);
  expect(input.evidence.wind.provider).not.toBe('station');
  const distance = calculateDistance({
    ...input, rawYards: 150, now, context: 'holeCard', target: { id: scope.targetId, kind: 'hole' },
    evidence: { ...input.evidence, raw: { source: 'card' } },
  });
  if ('error' in distance) throw new Error(distance.error);
  expect(buildCaddieDecision({ scope, distance, metric: 'carry', profiles: [], numbers: bag }).adjustedYards).toBeNull();
});
