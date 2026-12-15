import { describe, expect, it } from 'vitest';
import {
  adviceMode, buildCaddieDecision, buildProfiles, calculateDistance, decisionIdentity,
  independentlyMeasuredCount, reportedDistanceProfile, blendSameMetric, stricterAdvicePolicy,
  type CaddieDecisionInput, type DistanceObservation, type DistanceResult,
} from '@coopr/engine';

function profile(n: number, overrides: Partial<DistanceObservation> = {}) {
  return buildProfiles(Array.from({ length: n }, (_, i) => ({ observationId: `shot-${i}`, clubId: '7i', clubLabel: '7 iron',
    environment: 'course' as const, swingMode: 'full', metric: 'carry' as const, yards: 156 + i / 10,
    aggregation: 'shot' as const, qualityLabel: 'unknown' as const, lateralMiss: 'none' as const, ...overrides })))[0]!;
}
function distance(rawYards = 150, kind: 'green' | 'hazard' = 'green'): DistanceResult {
  const d = calculateDistance({ context: 'shot', rawYards, headwindMph: 0, elevationFeet: 0, temperatureF: 75,
    target: { id: 'target-1', kind }, evidence: { raw: { source: 'manual', targetId: 'target-1' },
      wind: { source: 'manual' }, temperature: { source: 'manual' }, elevation: { source: 'manual', targetId: 'target-1' } } });
  if ('error' in d) throw new Error(d.error);
  return d;
}
function request(n = 8): CaddieDecisionInput {
  return { scope: { roundId: 'round-1', courseId: 'course-1', hole: 1, tee: 'white', targetId: 'target-1', profileRevision: '1' },
    distance: distance(), profiles: [profile(n)], metric: 'carry' };
}

describe('measured evidence decision', () => {
  it('starts at one shot and needs eight for firm advice, without treating aggregates as shots', () => {
    for (const n of [1,2,3,4]) {
      expect(buildCaddieDecision(request(n))).toMatchObject({clubId:'7i',status:'preliminary',sampleCount:n,observedBand:null});
    }
    expect(buildCaddieDecision({...request(),profiles:[profile(10,{swingMode:'starter'})]}).status).toBe('preliminary');
    expect(buildCaddieDecision({...request(1),candidateClubIds:[]}).clubId).toBeNull();
    expect(buildCaddieDecision({...request(1),distance:distance(150,'hazard')}).clubId).toBeNull();
    expect(buildCaddieDecision(request(5)).status).toBe('preliminary');
    expect(buildCaddieDecision(request(8)).status).toBe('recommend');
    const reported = reportedDistanceProfile({ clubLabel: '7 iron', metric: 'carry', yards: 155, sampleSize: 100, environment: 'range', sourceApp: 'Example' });
    const blended = blendSameMetric([profile(8), { ...reported, clubId: '7i', swingMode: 'full' }]);
    for (const p of [reported, blended, { ...profile(8), measured: undefined }]) {
      expect(independentlyMeasuredCount(p)).toBe(0);
      expect(buildCaddieDecision({ ...request(), profiles: [p] }).clubId).toBeNull();
    }
  });
  it('deduplicates known shot IDs and rejects conflicting copies and invalid measurements', () => {
    expect(independentlyMeasuredCount(profile(14, { observationId: 'same-shot', yards: 157 }))).toBe(1);
    expect(buildProfiles(Array.from({ length: 8 }, (_, i) => ({ observationId: 'conflict', clubId: '7i', clubLabel: '7 iron',
      environment: 'course', swingMode: 'full', metric: 'carry', yards: i + 150, qualityLabel: 'unknown', aggregation: 'shot', lateralMiss: 'none' })))).toEqual([]);
    expect(buildProfiles([{ clubId: 'x', clubLabel: 'x', environment: 'course', swingMode: 'full', metric: 'carry', yards: NaN, qualityLabel: 'unknown', aggregation: 'shot', lateralMiss: 'none' }])).toEqual([]);
    expect(independentlyMeasuredCount(profile(8, { observationId: undefined }))).toBe(0);
    const originals: DistanceObservation[] = Array.from({ length: 14 }, (_, i) => ({ observationId: `id-${i}`, clubId: '7i', clubLabel: '7 iron', environment: 'course', swingMode: 'full', metric: 'carry', yards: 156 + i / 10, qualityLabel: 'unknown', aggregation: 'shot', lateralMiss: 'none' }));
    expect(buildProfiles([...originals, ...originals.map(o => ({ ...o, environment: 'range' as const, yards: 145 }))])).toEqual([]);
    expect(buildProfiles([...originals, ...originals.map(o => ({ ...o, metric: 'total' as const, yards: o.yards + 10 }))])).toHaveLength(2);
  });
  it('does not turn card, unknown target, or unverified GPS into current-ball advice', () => {
    const d = distance();
    for (const invalid of [
      { ...d, context: 'holeCard' as const },
      { ...d, evidence: { ...d.evidence, raw: { source: 'card' as const } } },
      { ...d, target: { id: 'different', kind: 'green' as const } },
      { ...d, target: { id: 'target-1', kind: 'unknown' as const } },
      { ...d, evidence: { ...d.evidence, raw: { source: 'gps' as const } } },
      { ...d, unavailableReasons: { raw: 'stale' } },
    ]) expect(buildCaddieDecision({ ...request(), distance: invalid }).clubId).toBeNull();
    expect(buildCaddieDecision(request()).aim).toBeNull();
    expect(buildCaddieDecision({ ...request(), aim: { targetId: 'wrong', label: 'Pin', verified: true } }).aim).toBeNull();
  });
  it('requires 14 measured carries, target proof, matching environment, complete adjustments and minimum beyond margin', () => {
    const d = distance(150, 'hazard');
    expect(buildCaddieDecision({ ...request(8), distance: d }).clubId).toBeNull();
    const base = { ...request(14), distance: d, forcedCarry: { geometryVerified: true, currentBallVerified: true, adjustedCarry: d, environment: 'course' as const, swingMode: 'full' } };
    const supported = buildCaddieDecision(base);
    expect(supported.clubId).toBe('7i');
    expect(supported.reason).toBe('Measured sample supports this carry; not guaranteed.');
    expect(supported.evidence.join(' ')).toMatch(/not a success probability/);
    for (const patch of [
      {profiles:[profile(20,{swingMode:'starter'})],forcedCarry:{...base.forcedCarry,swingMode:'starter'}},
      { profiles: [profile(13)] }, { profiles: [profile(14, { yards: 155 })] },
      { profiles: [profile(14, { metric: 'total' })] },
      { forcedCarry: { ...base.forcedCarry, geometryVerified: false } },
      { forcedCarry: { ...base.forcedCarry, currentBallVerified: false } },
      { forcedCarry: { ...base.forcedCarry, environment: 'range' as const } },
      { forcedCarry: { ...base.forcedCarry, adjustedCarry: { ...d, playsLikeYards: null } } },
    ]) expect(buildCaddieDecision({ ...base, ...patch }).clubId).toBeNull();
  });
  it('uses only the wedge matrix within40 yards and refuses invented partial swings', () => {
    const input = { ...request(), distance: distance(35) };
    expect(buildCaddieDecision(input).clubId).toBeNull();
    expect(buildCaddieDecision({ ...input, wedges: [{ clubId: 'sw', clubLabel: 'Sand wedge', length: 'half', carryYards: 36 }] }).clubId).toBe('sw');
    expect(buildCaddieDecision({ ...request(), distance: distance(65) }).clubId).toBeNull();
  });
  it('suppresses computed advice and evidence in restricted and device-prohibited modes', () => {
    const restricted = buildCaddieDecision({ ...request(), policy: { mode: 'practice', competitive: true, confirmed: false } });
    expect(restricted.status).toBe('restricted');
    expect(restricted.rawYards).toBe(150);
    expect(restricted.adjustedYards).toBeNull();
    expect(restricted.clubId).toBeNull();
    expect(restricted.observedBand).toBeNull();
    expect(restricted.evidence).toEqual([]);
    expect(restricted.id).not.toContain('temperature');
    const banned = buildCaddieDecision({ ...request(), policy: { mode: 'devices_prohibited', competitive: true, confirmed: true } });
    expect(banned.rawYards).toBeNull();
    expect(adviceMode(stricterAdvicePolicy({ mode: 'practice', competitive: false, confirmed: true }, { mode: 'distance_only', competitive: true, confirmed: true }))).toBe('distance_only');
  });
  it('invalidates context identity on round, course, hole, tee, target, profile, conditions or policy changes', () => {
    const input = request();
    const key = decisionIdentity(input);
    for (const field of ['roundId', 'courseId', 'hole', 'tee', 'targetId', 'profileRevision'] as const) {
      expect(decisionIdentity({ ...input, scope: { ...input.scope, [field]: field === 'hole' ? 2 : 'changed' } })).not.toBe(key);
    }
    expect(decisionIdentity({ ...input, distance: distance(151) })).not.toBe(key);
    expect(decisionIdentity({ ...input, policy: { mode: 'distance_only', competitive: false, confirmed: true } })).not.toBe(key);
  });
});

import {planningCarry,PRACTICE_POLICY,RESTRICTED_POLICY} from '@coopr/engine'
it('compares only unadjusted measured carries on open practice targets',()=>{
 const input={...request(1),policy:PRACTICE_POLICY}
 expect(planningCarry(input,155,false)).toMatchObject({label:'7 iron',count:1,band:null})
 expect(planningCarry({...input,profiles:[profile(9)]},156,false)?.band?.low).toBeGreaterThan(150)
 expect(planningCarry(input,155,true)).toBeNull()
 expect(planningCarry({...input,policy:RESTRICTED_POLICY},155,false)).toBeNull()
 expect(planningCarry({...input,profiles:[profile(8,{metric:'total'})]},155,false)).toBeNull()
 expect(planningCarry({...input,candidateClubIds:[]},155,false)).toBeNull()
 expect(planningCarry(input,200,false)).toBeNull()
})
