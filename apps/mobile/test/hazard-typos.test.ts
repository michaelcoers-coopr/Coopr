import { expect, it } from 'vitest';
import { buildCaddieDecision, buildTalkContext, calculateDistance, parseAsk, type BagNumber, type DistanceInput } from '@coopr/engine';
import { requestTalk } from '../src/talk-client';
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
    hole: 1, par: 4, gpsYards: null,
  });
}
const warn = /can't confirm clearance/i;

function typos(word: string) {
  const out = new Set<string>();
  for (let i = 0; i < word.length; i++) {
    out.add(word.slice(0, i) + word.slice(i + 1));
    out.add(word.slice(0, i) + word[i] + word.slice(i));
    if (i < word.length - 1) out.add(word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2));
    for (const letter of 'abcdefghijklmnopqrstuvwxyz') {
      if (letter !== word[i]) out.add(word.slice(0, i) + letter + word.slice(i + 1));
    }
  }
  out.delete(word);
  return [...out].filter(item => item.length >= 3);
}

const HAZARDS = ['water', 'pond', 'lake', 'creek', 'bunker', 'hazard', 'ditch'];
const CARRIES = ['carry', 'clear', 'across'];

it('warns on generated one-letter typos of hazard and carry words', async () => {
  const context = ctx();
  const misses: string[] = [];
  for (const word of HAZARDS) {
    for (const typo of typos(word)) {
      const q = `is the ${typo} in play`;
      const line = (await requestTalk(q, context)).line;
      if (!warn.test(line)) misses.push(q);
    }
  }
  for (const word of CARRIES) {
    for (const typo of typos(word)) {
      const q = `can I ${typo} the pond`;
      const line = (await requestTalk(q, context)).line;
      if (!warn.test(line)) misses.push(q);
    }
  }
  expect(misses).toEqual([]);
});

it.each([
  'will my ball cary the watter',
  'is the pawnd in play',
  'is the waiter carryable',
  'should i layup short of the pawnd',
  'is the blorp in play',
])('warns on a misheard or unrecognized clearance question: %s', async (q) => {
  expect((await requestTalk(q, ctx())).line).toMatch(warn);
});

it.each([
  'What club should I hit?',
  'How far do I carry it?',
  'Can I hit the three wood?',
  'Should I use the gap wedge?',
  'What about the gap wedge?',
  'Is my hybrid in play?',
  'How far to the green?',
  'Wind check',
  'I wish I had a longer club',
  'which club for this trip',
  'what club down the lane',
])('keeps an ordinary question ordinary: %s', async (q) => {
  expect((await requestTalk(q, ctx())).line).not.toMatch(warn);
});

it('still warns when the gap itself is the hazard', async () => {
  expect((await requestTalk('Can my hybrid carry the gap?', ctx())).line).toMatch(warn);
});

it('ends a pending hazard on a complete ordinary question and keeps it for a true follow-up', async () => {
  const context = ctx();
  await requestTalk('Can I clear the pond?', context);
  expect((await requestTalk('what club from here?', context, undefined, true)).line).not.toMatch(warn);
  expect((await requestTalk('distance to the center of the green?', context, undefined, true)).line).not.toMatch(warn);
  const yards = await requestTalk('90 yards to the pin, what club?', context, undefined, true);
  expect(yards.line).not.toMatch(warn);
  expect(yards.offerYards).toBe(90);
  expect((await requestTalk('can I make it?', context, undefined, true)).line).toMatch(warn);
  expect((await requestTalk('what about with a 5 iron?', context, undefined, true)).line).toMatch(warn);
  expect((await requestTalk('would laying up be smarter?', context, undefined, true)).line).toMatch(warn);
});

it.each([
  'Is the creek on the left?',
  'Distance to the center of the green?',
  'What yardage is the green from here?',
])('answers a location or green distance question without a club plan: %s', async (q) => {
  const line = (await requestTalk(q, ctx())).line;
  expect(line).not.toMatch(warn);
  expect(line).toMatch(/does not have|yards on the card/i);
  expect(line).not.toMatch(/Tee plan|Club 165/i);
});

it('parses a hyphenated yardage and offers no button for two spoken yardages', async () => {
  expect((await parseAsk('thirty-one yards')).distanceYards).toBe(31);
  const reply = await requestTalk('one forty or one fifty, which club?', ctx());
  expect(reply.offerYards).toBeUndefined();
});

it('corrects the reported mishearings', () => {
  expect(tolerateQuestion('will my ball cary the watter')).toContain('carry');
  expect(tolerateQuestion('is the pawnd in play')).toContain('pond');
});
