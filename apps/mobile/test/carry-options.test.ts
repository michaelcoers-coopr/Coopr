import { describe, it, expect } from 'vitest';
import {
  compareCarries,
  resolveTarget,
  landingPoint,
  targetFit,
  type PlannerBag,
} from '../src/hole/carry-options';
import {
  buildProfiles,
  PRACTICE_POLICY,
  RESTRICTED_POLICY,
  type DistanceObservation,
  type DistanceProfile,
} from '@coopr/engine';
import { assessAim, shotMap, yardsBetween, auburnCourse, highCedarsCourse, type ShotMap } from '@coopr/course';

const tee = shotMap('auburn', 1, 'white')!;
function measured(distances: number[], overrides: Partial<DistanceObservation> = {}) {
  return buildProfiles(
    distances.map((yards, i) => ({
      observationId: 'measurement-' + i,
      clubId: '7i',
      clubLabel: '7 iron',
      environment: 'simulator' as const,
      swingMode: 'stock',
      metric: 'carry' as const,
      yards,
      aggregation: 'shot' as const,
      qualityLabel: 'unknown' as const,
      lateralMiss: 'none' as const,
      ...overrides,
    })),
  )[0]!;
}
function bag(...profiles: DistanceProfile[]): PlannerBag {
  return { candidateClubIds: ['7i'], policy: PRACTICE_POLICY, profiles };
}
describe('Practice carry targets', () => {
  it('sets a straight carry on the route through a dogleg and leaves a real distance to center', () => {
    const line = [
      { x: 0, y: 0 },
      { x: 30, y: -40 },
      { x: 130, y: -40 },
    ];
    const p = landingPoint(line, 100)!;
    expect(p.y).toBeCloseTo(-40);
    expect(yardsBetween(line[0]!, p)).toBeCloseTo(100, 3);
    expect(landingPoint(line, 150)).toBeNull();
    expect(landingPoint(line, 40)).toBeNull();
    expect(landingPoint(line, 40.4)).toBeNull();
    expect(landingPoint(line, NaN)).toBeNull();
    const b = bag(measured([231, 232, 234, 235, 236, 237, 238, 239]));
    const choice = compareCarries(b, tee)[0]!;
    expect(choice.leave).toBe(Math.round(yardsBetween(choice.target, tee.center)));
    expect(choice.pick.count).toBe(8);
    expect(choice.pick.carry).toEqual(235.5);
    expect(choice.pick.band!.high).toBeGreaterThan(choice.pick.carry);
    expect(targetFit(choice.pick.carry, 235)).toEqual('1 yd long');
    expect(targetFit(145, 150)).toEqual('5 yd short');
    expect(targetFit(145, 145)).toEqual('On target');
  });
  it('respects a chosen sample even when a nearby club has more data and re-ranks when the user retargets', () => {
    const b = bag(measured([165]), measured([164, 165, 166, 167, 168, 169], { environment: 'course' }));
    const choices = compareCarries(b, tee);
    expect(choices.length).toEqual(2);
    const choice = choices[0]!;
    expect(resolveTarget(b, tee, choice.target, false, choice).pick).toMatchObject({
      carry: 165,
      environment: 'simulator',
      count: 1,
      band: null,
    });
    expect(resolveTarget(b, tee, { ...choice.target }, false, choice).pick?.environment).toBe('course');
    expect(resolveTarget(b, tee, tee.shot!, false, choice).pick).toBeNull();
  });
  it('rejects restricted advice, excluded clubs, totals, averages, mismatches and blends', () => {
    const measuredCarry = measured([140]);
    for (const b of [
      { ...bag(measuredCarry), policy: RESTRICTED_POLICY },
      { ...bag(measuredCarry), candidateClubIds: [] },
      bag(measured([140], { metric: 'total' })),
      bag({ ...measuredCarry, blended: true }),
      bag({ ...measuredCarry, reported: true }),
      bag({ ...measuredCarry, measured: undefined }),
      bag(measured([140], { swingMode: 'unknown' })),
    ]) {
      expect(compareCarries(b, tee)).toEqual([]);
      expect(resolveTarget(b, tee, landingPoint(tee.line, 140)!, false).pick).toBeNull();
    }
    const starter = bag(measured([150, 151, 152, 153, 154, 155], { swingMode: 'starter' }));
    expect(compareCarries(starter, tee)[0]!.pick.band).toBeNull();
  });
  it('withholds picks and alternatives for hazardous landing or carry spread', () => {
    const base = bag(measured([145, 146, 150, 150, 154, 175, 180]));
    const hazard: ShotMap = {
      ...tee,
      obstacles: [
        {
          kind: 'water',
          side: 'crosses',
          offset: 0,
          near: 190,
          far: 200,
          mark: landingPoint(tee.line, 195)!,
          ring: [],
        },
      ],
    };
    const target = landingPoint(tee.line, 150)!;
    expect(assessAim(hazard, target).some((x) => x.caution)).toBe(false);
    expect(resolveTarget(base, hazard, target, false)).toEqual({ pick: null, spreadWarning: true });
    expect(compareCarries(base, hazard)).toEqual([]);
    expect(resolveTarget(base, tee, target, true).pick).toBeNull();
    expect(compareCarries(bag(measured([178])), hazard)).toHaveLength(0);
  });
});

it('keeps measured alternatives on the route for all 126 tee and hole combinations', () => {
  const b = bag(measured([110, 111, 113, 114, 116]), measured([148]), measured([218, 219, 221, 223, 226]));
  let cases = 0;
  for (const course of [auburnCourse, highCedarsCourse])
    for (const hole of course.holes)
      for (const tee of Object.keys(hole.yards)) {
        const map = shotMap(course === auburnCourse ? 'auburn' : 'high-cedars', hole.hole, tee)!;
        cases++;
        for (const c of compareCarries(b, map)) {
          expect(yardsBetween(map.start, c.target)).toBeCloseTo(c.pick.carry, 3);
          expect(assessAim(map, c.target).every((h) => !h.caution)).toBe(true);
          expect(resolveTarget(b, map, c.target, false, c).pick?.carry).toBe(c.pick.carry);
        }
      }
  expect(cases).toEqual(126);
});

it('pairs measured stock carries by environment and keeps early matches tentative', async () => {
  const { pairCarries } = await import('../src/hole/carry-options');
  const first = measured([230]);
  const firstOption = compareCarries(bag(first), tee)[0]!;
  const second = measured([firstOption.leave], { clubId: '8i', clubLabel: '8 iron' });
  const both = { ...bag(first, second), candidateClubIds: ['7i', '8i'] };
  expect(pairCarries(both, [firstOption])).toMatchObject({ tentative: true, gap: 0, second: { label: '8 iron' } });
  expect(pairCarries({ ...both, policy: RESTRICTED_POLICY }, [firstOption])).toBeNull();
  expect(pairCarries({ ...both, profiles: [first, { ...second, environment: 'course' }] }, [firstOption])).toBeNull();
  expect(pairCarries(bag(first, second), [firstOption])).toBeNull();
});

it('speaks a qualified pick only when a checked decision supports it', async () => {
  const { clubCall } = await import('../src/club-call');
  const call = { clubLabel: '7i', rawYards: 156, adjustedYards: null, sampleCount: 1, status: 'preliminary' as const };
  expect(clubCall(call)).toContain('tentative');
  expect(clubCall(call)).toContain('before adjustments');
  expect(clubCall({ ...call, status: 'restricted' })).toBeNull();
  expect(clubCall({ ...call, sampleCount: 0 })).toBeNull();
  expect(clubCall({ ...call, adjustedYards: 161 })).toContain('161');
});

it('credits only linked simulator carries when founder tools are enabled', async () => {
  const { measuredSource } = await import('../src/club-call');
  const profile = measured([145, 147]);
  const row = { id: 'measurement-0', clubId: '7i', clubLabel: '7 iron', environment: 'simulator' as const,
    origin: 'csv' as const, sourceApp: 'TrackMan transcription', carry: 145, total: null, swingMode: 'stock',
    lateralMiss: 'none' as const, capturedOn: null };
  expect(measuredSource(profile, [row, row])).toBe(process.env.EXPO_PUBLIC_FOUNDER_TOOLS === '1' ? '1 of 2 from TrackMan' : null);
  expect(measuredSource(profile, [{ ...row, id: 'unrelated' }])).toBeNull();
  expect(measuredSource(profile, [{ ...row, carry: null, total: 145 }])).toBeNull();
});
