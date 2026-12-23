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
        expect(pick.basis).toMatch(kind === 'starter' ? /^estimated total$/ : /^measured (carry|total)$/);
      },
    );
  }
