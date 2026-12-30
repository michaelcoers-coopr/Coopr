import { expect, it } from 'vitest';
import { buildCaddieDecision, buildTalkContext, calculateDistance, type BagNumber, type DistanceInput } from '@coopr/engine';
import { requestTalk, PLAN_HAZARD_NOTE } from '../src/talk-client';
import { tolerateQuestion } from '../src/checked-answer';

const now = 2_000_000;
const scope = { roundId: 'test', courseId: 'auburn', hole: 1, tee: 'white', targetId: '1:card', profileRevision: 'v1' };
const bag: BagNumber[] = [
  { clubId: '150', label: 'Club 150', yards: 150, source: 'entered', metric: 'carry' },
  { clubId: '165', label: 'Club 165', yards: 165, source: 'estimated', metric: 'total' },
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
function ctx() {
  const distance = calculateDistance(card);
  if ('error' in distance) throw new Error(distance.error);
  return buildTalkContext({
    decision: buildCaddieDecision({ scope, distance, metric: 'carry', profiles: [], numbers: bag }),
    hole: 1, par: 4, gpsYards: null, scoreStrokes: 4,
  });
}
const warn = /can't confirm clearance/i;
const plan = /Club 165|Green center|Tee plan|lay-up/i;

it.each([
  'is the crick reachable',
  'should I lay up short of the crick',
  'should I lay up short of the wadder',
  'should I lay up short of the ponder',
  'lay up before the watah',
  'is the crick short of the green',
])('warns on a misheard or unknown hazard shape: %s', async (q) => {
  expect((await requestTalk(q, ctx())).line).toMatch(warn);
});

it.each([
  'where is the crick',
  'how far is the crick',
])('answers a crick location question without a plan: %s', async (q) => {
  const line = (await requestTalk(q, ctx())).line;
  expect(line).toMatch(/does not have a verified/i);
  expect(line).not.toMatch(plan);
  expect(line).not.toMatch(warn);
});

it.each([
  'I wish I had a longer club',
  'which club for this trip',
  'what club down the lane',
])('does not rewrite a real English word into a hazard: %s', async (q) => {
  expect(tolerateQuestion(q)).toBe(q.toLowerCase());
  const line = (await requestTalk(q, ctx())).line;
  expect(line).not.toMatch(warn);
});

it('ends a pending hazard on a complete club question and keeps it for a bare follow-up', async () => {
  const context = ctx();
  await requestTalk('Can I clear the pond?', context);
  for (const q of [
    'which club from here', 'what club should I hit', 'can I hit driver', 'can I use my hybrid',
    'can I hit a 6 iron', 'what about my wedge', 'is it into the wind',
  ]) {
    const line = (await requestTalk(q, context, undefined, true)).line;
    expect(line, q).not.toMatch(warn);
  }
  for (const q of ['Can I make it?', 'will it clear?', 'can I fly it?', 'what about with a 5 iron?', 'would laying up be smarter?']) {
    expect((await requestTalk(q, context, undefined, true)).line, q).toMatch(warn);
  }
});

it.each(['90 yards', 'ninety yards'])('offers Use 90 yards for a bare yardage: %s', async (q) => {
  const fresh = await requestTalk(q, ctx());
  expect(fresh.offerYards).toBe(90);
  expect(fresh.line).not.toMatch(warn);
  const pending = await requestTalk(q, ctx(), undefined, true);
  expect(pending.offerYards).toBe(90);
  expect(pending.line).not.toMatch(warn);
});

it('adds the short hazard sentence to every plan reply and to no other reply', async () => {
  const context = ctx();
  const decision = context.decision!;
  const planAsks = [
    'What club should I hit?', 'Club pick', 'Why that club?', 'What does this play like?',
    'which club from here', 'can I hit driver', 'blorple the zazzle', 'xyzzy',
  ];
  for (const q of planAsks) {
    const line = (await requestTalk(q, context)).line;
    if (!plan.test(line) && !line.includes(decision.action)) continue;
    const covered = line.includes(PLAN_HAZARD_NOTE) || warn.test(line) || line.includes('Check hazards separately');
    expect(covered, `${q} => ${line}`).toBe(true);
    expect(line.includes(PLAN_HAZARD_NOTE) && (warn.test(line) || line.includes('Check hazards separately')), q).toBe(false);
  }
  for (const q of ['Wind check', "What's my score?", 'What hole am I on?', 'How far to the green?', 'Distance to the center of the green?']) {
    const line = (await requestTalk(q, context)).line;
    expect(line, q).not.toContain(PLAN_HAZARD_NOTE);
    expect(line, q).not.toMatch(warn);
  }
  const hazard = (await requestTalk('Can I clear the pond?', context)).line;
  expect(hazard).toMatch(warn);
  expect(hazard).not.toContain(PLAN_HAZARD_NOTE);
});
