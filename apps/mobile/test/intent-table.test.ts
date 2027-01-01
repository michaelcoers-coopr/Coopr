import { expect, it } from 'vitest';
import { buildCaddieDecision, buildTalkContext, calculateDistance, type BagNumber, type DistanceInput } from '@coopr/engine';
import { requestTalk } from '../src/talk-client';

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
  const decision = buildCaddieDecision({ scope, distance, metric: 'carry', profiles: [], numbers: bag });
  return buildTalkContext({ decision, hole: 1, par: 4, gpsYards: null });
}

/** Written before the intent rules were tuned. */
export const NEW_PHRASINGS: Array<[string, 'clearance' | 'location' | 'club']> = [
  ['Is it carryable?', 'clearance'],
  ['Can I pipe driver over it?', 'clearance'],
  ['Can I bomb it across?', 'clearance'],
  ['Will this shot get past the hazard?', 'clearance'],
  ['Could the ball carry over that?', 'clearance'],
  ['Do I have enough to fly it across?', 'clearance'],
  ['Should this club get me over?', 'clearance'],
  ['Can we clear that from here?', 'clearance'],
  ['Will my drive carry the trouble?', 'clearance'],
  ['Is the carry enough to get across?', 'clearance'],
  ['How much carry do I need to get over it?', 'clearance'],
  ['Can I send it over the hazard?', 'clearance'],
  ['Would a hybrid fly that?', 'clearance'],
  ['Am I long enough to carry it?', 'clearance'],
  ['Does this club clear it?', 'clearance'],
  ['Can I get the ball past it?', 'clearance'],
  ['Will it stay dry if I go for it?', 'clearance'],
  ['Should I try to carry that?', 'clearance'],
  ['Is there enough club to cross it?', 'clearance'],
  ['Can the shot make it over?', 'clearance'],
  ['Where are the bunkers?', 'location'],
  ['How far to the pond?', 'location'],
  ['Is the water left or right?', 'location'],
  ['How far away is the creek?', 'location'],
  ['Where is the bunker on this hole?', 'location'],
  ['Any hazards up ahead?', 'location'],
  ['How far to the front edge of the green?', 'location'],
  ['How far is the back edge?', 'location'],
  ['What is the carry to the front edge of the green?', 'location'],
  ['How far do I need to carry it to the green?', 'location'],
  ['Distance to the front of the green?', 'location'],
  ['Which side is the water on?', 'location'],
  ['Where is the pond from here?', 'location'],
  ['How far is the left bunker?', 'location'],
  ['Is there a creek on this hole?', 'location'],
  ['Where does the green start?', 'location'],
  ['How many yards to the back of the green?', 'location'],
  ['Any water on the right?', 'location'],
  ['Where are the hazards?', 'location'],
  ['How far to the right edge?', 'location'],
  ['What club should I hit?', 'club'],
  ['Which club from here?', 'club'],
  ['What would you play?', 'club'],
  ['Club pick please', 'club'],
  ['What is the play?', 'club'],
  ['Should I hit driver?', 'club'],
  ['Could I use the hybrid?', 'club'],
  ['What club for this shot?', 'club'],
  ['Give me a club', 'club'],
  ['Which iron should I use?', 'club'],
  ['What should I play off the tee?', 'club'],
  ['Can I hit the three wood?', 'club'],
  ['Should I use the fifty four degree?', 'club'],
  ['What about the one on the left?', 'club'],
  ['Is the hybrid the right club?', 'club'],
  ['What club do you like here?', 'club'],
  ['Should I play it safe with an iron?', 'club'],
  ['Which club gets me to the green?', 'club'],
  ['What is my club for this yardage?', 'club'],
  ['Tell me the club', 'club'],
  ['How should I play this shot?', 'club'],
  ['What club fits this distance?', 'club'],
];

it('classifies the new phrasing table through requestTalk', async () => {
  const context = ctx();
  let passed = 0;
  const misses: string[] = [];
  for (const [phrase, intent] of NEW_PHRASINGS) {
    const reply = await requestTalk(phrase, context);
    const clearance = /can't confirm clearance/i.test(reply.line);
    const location = /does not have|do not have|don't have/i.test(reply.line) && !clearance;
    const club = /Club 165|Green center|Tee plan/i.test(reply.line) && !clearance;
    const ok = intent === 'clearance' ? clearance && !/you can clear|will clear|safe to/i.test(reply.line)
      : intent === 'location' ? location && !/\bno water\b|\bno bunker\b/i.test(reply.line)
      : club;
    if (ok) passed += 1;
    else misses.push(`${intent}: ${phrase} => ${reply.line}`);
  }
  console.log(`intent table ${passed}/${NEW_PHRASINGS.length}`);
  if (misses.length) console.log(misses.join('\n'));
  expect(NEW_PHRASINGS.length).toBeGreaterThanOrEqual(60);
  expect(passed).toBe(NEW_PHRASINGS.length);
});
