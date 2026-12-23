import { it, vi, expect } from 'vitest';
import { homeRounds } from '../src/home/rounds';
import { starterBag, bagNumbers, stockCall } from '@coopr/engine';
import { highCedarsCourse, auburnCourse } from '@coopr/course';
import { loadFounderDataset, profilesFromFounder } from '@coopr/seed';
const auburn = { hole: 2, tee: 'white' as const, strokes: Array(18).fill(null) };
it('keeps inactive courses out of Home and handles a generic preview save without an Auburn fallback', () => {
  const snapshot = {
    auburnOpen: null,
    highCedarsOpen: null,
    courseOpen: { missing: auburn, 'sample-links': auburn, auburn },
  };
  vi.stubEnv('EXPO_PUBLIC_FOUNDER_TOOLS', '0');
  try {
    expect(homeRounds(snapshot)).toEqual([]);
    vi.stubEnv('EXPO_PUBLIC_FOUNDER_TOOLS', '1');
    expect(homeRounds(snapshot)).toMatchObject([
      { courseId: 'sample-links', route: '/c/sample-links/play', weather: null },
    ]);
  } finally {
    vi.unstubAllEnvs();
  }
});

const seed = loadFounderDataset(),
  profiles = profilesFromFounder(seed);
const inPlay = seed.bags.find((b) => b.kind === 'in_play')!;
const clubs = seed.memberships
  .filter((m) => m.bagId === inPlay.id)
  .map((m) => ({ id: m.clubId, label: seed.clubs.find((c) => c.id === m.clubId)!.label, slot: 'in_play' }));
it('keeps fourteen founder clubs and stable independent identities without changing swing type', () => {
  expect(clubs).toHaveLength(14);
  expect(profilesFromFounder(loadFounderDataset())).toEqual(profiles);
  expect(profiles.some((p) => p.swingMode === 'unknown')).toBe(true);
  for (const p of profiles) expect(new Set(p.measured?.observationIds).size).toBe(p.sampleSize);
});
for (const course of [highCedarsCourse, auburnCourse])
  for (const kind of ['starter', 'founder']) {
    it.each(course.holes.map((h) => [h.hole, h.yards.white]))(
      course.name + ' ' + kind + ' tee %i calls a club at %i yards',
      (hole, yards) => {
        const bag = starterBag(4);
        const numbers = kind === 'starter' ? bagNumbers(bag.clubs, [], bag.numbers) : bagNumbers(clubs, profiles);
        const pick = stockCall(numbers, yards, true)!;
        expect(pick.label).toBeTruthy();
        const flagged = kind === 'founder' && ['7-iron', '9-iron'].includes(pick.label);
        if (flagged) expect(pick.basis).toBe('measured total · limited confidence');
        else expect(pick.basis).toMatch(kind === 'starter' ? /^estimated total$/ : /^measured (carry|total)$/);
      },
    );
  }

it('flags only inverted gaps across the founder bag, independent of the order in Bag', () => {
  const numbers = bagNumbers([...clubs].reverse(), profiles);
  expect(numbers.filter((n) => n.reviewConfidence).map((n) => n.label).sort()).toEqual(['7-iron', '9-iron']);
});

it.each([['7-iron', '6-iron'], ['9-iron', '8-iron']])(
  'names both %s and %s without guessing which reading is wrong',
  (shorter, longer) => {
    const numbers = bagNumbers([...clubs].reverse(), profiles);
    const previous = numbers.find((n) => n.label === longer)!;
    const flagged = numbers.find((n) => n.label === shorter)!;
    for (const n of [previous, flagged]) {
      const profile = profiles.find((p) => p.clubId === n.clubId && p.metric === 'total')!;
      expect(n).toMatchObject({ yards: Math.round(profile.stockYards), source: 'measured', metric: 'total' });
    }
    expect(flagged.yards).toBeGreaterThan(previous.yards);
    expect(previous.reviewNote).toBeUndefined();
    expect(previous.reviewConfidence).toBeUndefined();
    expect(flagged.reviewNote).toBe(`Your ${shorter} reads longer than your ${longer}. Either number could be off.`);
    expect(profiles.find((p) => p.clubId === flagged.clubId && p.metric === 'total')!.confidence).toBe('moderate');
    expect(flagged.reviewConfidence).toBe('limited');
    expect(stockCall(numbers, flagged.yards, false)).toMatchObject({
      clubId: flagged.clubId, yards: flagged.yards, basis: 'measured total · limited confidence',
    });
  },
);

it('clears the flag on correction and never compares a carry with a total or a benched club', () => {
  const bag = starterBag(1);
  const eight = bag.clubs.find((c) => c.label === '8 iron')!;
  const nine = bag.clubs.find((c) => c.label === '9 iron')!;
  const longer = bag.numbers[eight.id]!;
  const read = () => bagNumbers(bag.clubs, [], bag.numbers).find((n) => n.clubId === nine.id)!;
  bag.numbers[nine.id] = { ...longer, yards: longer.yards + 1, source: 'entered' };
  expect(read().reviewConfidence).toBe('insufficient');
  bag.numbers[nine.id]!.metric = 'carry';
  expect(read().reviewConfidence).toBeUndefined();
  expect(read().reviewNote).toBeUndefined();
  bag.numbers[nine.id]!.metric = 'total';
  expect(bagNumbers([{ ...eight, slot: 'testing' }, nine], [], bag.numbers)[1]?.reviewConfidence).toBeUndefined();
  bag.numbers[nine.id]!.yards = longer.yards;
  expect(read().reviewConfidence).toBeUndefined();
  expect(read().reviewNote).toBeUndefined();
});
