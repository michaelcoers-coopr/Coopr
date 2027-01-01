import { expect, it } from 'vitest';
import {
  bagNumbers,
  buildCaddieDecision,
  buildTalkContext,
  calculateDistance,
  sampleTalkReply,
  starterBag,
  stockCall,
  type DistanceResult,
} from '@coopr/engine';
import { auburnCourse, highCedarsCourse } from '@coopr/course';
import { clubCall } from '../src/club-call';
import { checkedAnswer } from '../src/checked-answer';

const starter = starterBag(4);
const numbers = bagNumbers(starter.clubs, [], starter.numbers);

function oldClosest(yards: number) {
  return [...numbers].sort(
    (a, b) =>
      Math.abs(a.yards - yards) - Math.abs(b.yards - yards) ||
      Number(b.metric === 'carry') - Number(a.metric === 'carry'),
  )[0]!;
}

function cardDistance(rawYards: number, targetId: string): DistanceResult {
  const d = calculateDistance({
    context: 'holeCard',
    rawYards,
    headwindMph: null,
    elevationFeet: null,
    temperatureF: null,
    target: { id: targetId, kind: 'hole' },
    evidence: {
      raw: { source: 'card' },
      wind: { source: 'weather' },
      elevation: { source: 'terrain', targetId },
      temperature: { source: 'weather' },
    },
  });
  if ('error' in d) throw new Error(d.error);
  return d;
}

const auburnAfter = [
  'Driver',
  'Driver',
  'Driver',
  '3 wood',
  'Driver',
  'Driver',
  'Driver',
  '7 iron',
  'Driver',
  'Driver',
  'Driver',
  'Driver',
  'Driver',
  '5 iron',
  'Driver',
  '5 iron',
  'Driver',
  'Driver',
] as const;

const cedarsAfter = [
  'Driver',
  'Driver',
  'Driver',
  'Driver',
  'Driver',
  'Driver',
  'Driver',
  '4 hybrid',
  'Driver',
  'Driver',
  '4 hybrid',
  'Driver',
  '6 iron',
  'Driver',
  'Driver',
  'Driver',
  'Driver',
  'Driver',
] as const;

it('lists every Auburn and High Cedars white-tee starter pick before and after the reach rule', () => {
  const holes = [
    ...auburnCourse.holes.map((hole) => ({ course: 'Auburn', hole: hole.hole, yards: hole.yards.white })),
    ...highCedarsCourse.holes.map((hole) => ({ course: 'High Cedars', hole: hole.hole, yards: hole.yards.white })),
  ];
  expect(holes).toHaveLength(36);
  const after = holes.map((row) => stockCall(numbers, row.yards, true)!.label);
  expect(after.slice(0, 18)).toEqual([...auburnAfter]);
  expect(after.slice(18)).toEqual([...cedarsAfter]);
  const changed = holes.flatMap((row, i) => {
    const before = oldClosest(row.yards).label;
    const next = after[i]!;
    return before === next ? [] : [`${row.course} ${row.hole} at ${row.yards}: ${before} -> ${next}`];
  });
  expect(changed).toEqual([
    'Auburn 14 at 151: 6 iron -> 5 iron',
    'High Cedars 2 at 195: 3 wood -> Driver',
  ]);
});

it('keeps the card, Ask COOPR, and Hear my club pick on the same club and yards', async () => {
  const yards = auburnCourse.holes[13]!.yards.white;
  const pick = stockCall(numbers, yards, true)!;
  const targetId = 'auburn-14-card';
  const decision = buildCaddieDecision({
    scope: { roundId: 'r', courseId: 'auburn', hole: 14, tee: 'white', targetId, profileRevision: '1' },
    distance: cardDistance(yards, targetId),
    metric: 'total',
    profiles: [],
    numbers,
  });
  expect(decision.clubLabel).toBe(pick.label);
  expect(decision.pick?.yards).toBe(pick.yards);
  const context = buildTalkContext({ hole: 14, par: 3, gpsYards: yards, decision, profiles: [] });
  const ask = await sampleTalkReply(context, 'What should I hit?');
  const checked = checkedAnswer('What should I hit?', context);
  const heard = clubCall(decision);
  for (const line of [ask.line, checked, heard]) {
    expect(line).toContain(pick.label);
    expect(line).toContain(String(pick.yards));
  }
  expect(decision.reason).toContain(String(pick.yards));
  expect(decision.clubLabel).toBe(pick.label);
  expect(pick.label).toBe('5 iron');
  expect(pick.yards).toBe(160);
  expect(stockCall(numbers, highCedarsCourse.holes[1]!.yards.white, true)?.label).toBe('Driver');
});
