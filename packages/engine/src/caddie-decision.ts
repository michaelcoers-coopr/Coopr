import type { DistanceMetric, EnvironmentName } from '@coopr/domain';
import type { DistanceResult } from './distance-model';
import { adviceMode, type RoundAdvicePolicy } from './advice-policy';
import { stockCall, type BagNumber } from './stock-call';
import type { DistanceProfile } from './profile';
import { shortShotCall, type ShortShotCell } from './phase2';

export interface DecisionScope {
  roundId: string;
  courseId: string;
  hole: number;
  tee: string;
  targetId: string;
  profileRevision: string;
}
export interface CarryEvidence {
  geometryVerified: boolean;
  currentBallVerified: boolean;
  adjustedCarry: DistanceResult;
  environment: EnvironmentName;
  swingMode: string;
}
export interface CaddieDecisionInput {
  scope: DecisionScope;
  policy?: RoundAdvicePolicy;
  distance: DistanceResult | null;
  metric: DistanceMetric;
  profiles: readonly DistanceProfile[];
  numbers?: readonly BagNumber[];
  candidateClubIds?: readonly string[];
  wedges?: readonly ShortShotCell[];
  /** Manual input is golfer-provided; GPS requires a verified current-ball target. */
  gpsTargetVerified?: boolean;
  forcedCarry?: CarryEvidence;
  /** Never infer a pin, center, or safe layup from intent alone. */
  aim?: { label: string; targetId: string; verified: boolean };
}
export interface CaddieDecision {
  id: string;
  scope: DecisionScope;
  status: 'unavailable' | 'restricted' | 'preliminary' | 'recommend';
  clubId: string | null;
  clubLabel: string | null;
  action: string;
  reason: string;
  rawYards: number | null;
  adjustedYards: number | null;
  aim: string | null;
  pick?: ReturnType<typeof stockCall>;
  teePlan?: TeePlan;
  sampleCount: number;
  observedBand: { p20: number; p50: number; p80: number; metric: DistanceMetric } | null;
  evidence: string[];
}

/** Identity changes with context and all decision inputs, including restrictions. */
export function decisionIdentity(input: CaddieDecisionInput): string {
  return JSON.stringify([
    input.scope,
    adviceMode(input.policy),
    input.distance,
    input.metric,
    input.profiles,
    input.numbers,
    input.candidateClubIds,
    input.wedges,
    input.gpsTargetVerified,
    input.forcedCarry,
    input.aim,
  ]);
}

function opaqueDecisionId(input: CaddieDecisionInput): string {
  // UI reference only, never an authorization token. Keep restricted inputs out of output IDs.
  let hash = 2166136261;
  for (const char of decisionIdentity(input)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return `decision-${(hash >>> 0).toString(16)}`;
}

export function independentlyMeasuredCount(profile: DistanceProfile): number {
  const m = profile.measured;
  if (
    profile.reported ||
    profile.blended ||
    !m?.comparable ||
    !m.observationIds ||
    !Number.isSafeInteger(m.sampleSize) ||
    m.sampleSize < 1 ||
    m.sampleSize !== profile.sampleSize ||
    m.observationIds.length !== m.sampleSize ||
    new Set(m.observationIds).size !== m.sampleSize ||
    m.observationIds.some((id) => !id.trim()) ||
    !Number.isFinite(m.minimumYards) ||
    m.minimumYards <= 0
  )
    return 0;
  return m.sampleSize;
}

export const FORCED_CARRY_MINIMUM = 14;
export const FORCED_CARRY_MARGIN_YARDS = 5;

function stockConditions(d: DistanceResult) {
  const weatherOk = (term: DistanceResult['wind'], evidence: DistanceResult['evidence']['wind']) =>
    !!term && evidence.source === 'weather' && !d.unavailableReasons[evidence === d.evidence.wind ? 'wind' : 'temperature'];
  const windOk = !!d.wind && d.evidence.wind.source === 'weather' && !d.unavailableReasons.wind;
  const tempOk = !!d.temperature && d.evidence.temperature.source === 'weather' && !d.unavailableReasons.temperature;
  const slopeOk = !!d.elevation && d.evidence.elevation.source === 'terrain'
    && d.evidence.elevation.targetId === d.target.id && !d.unavailableReasons.elevation;
  const legacy = Object.values(d.evidence).some(e => e.source === 'legacy');
  const slopeInvalid = d.unavailableReasons.elevation === 'Slope reading is out of range.'
    || d.unavailableReasons.elevation === 'That reading is for a different target.';
  if (!legacy && windOk && tempOk && !slopeInvalid) {
    const yards = d.rawYards + (windOk ? d.wind!.yards : 0) + (tempOk ? d.temperature!.yards : 0) + (slopeOk ? d.elevation!.yards : 0);
    if (Number.isFinite(yards) && yards > 0 && yards <= 1000) {
      const used = [windOk ? 'wind' : null, slopeOk ? 'slope' : null, tempOk ? 'temperature' : null].filter(Boolean);
      const omitted = [windOk ? null : 'Wind not included', slopeOk ? null : 'Slope not included', tempOk ? null : 'Temperature not included'].filter(Boolean);
      const age = d.weatherAgeMin != null ? ` Wind reading ${d.weatherAgeMin} min old.` : '';
      return {
        adjustedYards: yards,
        note: `Estimated ${Math.round(yards)} yd with ${used.join(', ')}.${omitted.length ? ' ' + omitted.join('. ') + '.' : ''}${age} Check hazards separately.`,
      };
    }
  }
  const reasons = d.unavailableReasons;
  const timing = [reasons.wind, reasons.temperature, reasons.raw].find(reason => reason && /too old|ahead of the clock|time is missing/i.test(reason));
  const missing = d.missing.length
    ? d.missing.map(item => item === 'elevation' ? 'Slope not included' : 'Check ' + item).join('. ') + '.'
    : 'Conditions unverified.';
  return { adjustedYards: null, note: 'Unadjusted. ' + (timing ?? reasons.result ?? missing) };
}

/** One deterministic decision, reused by UI and language surfaces. No network or clock. */
export function buildCaddieDecision(input: CaddieDecisionInput): CaddieDecision {
  const d = input.distance;

  const rawValid = d != null && !d.unavailableReasons.raw && Number.isFinite(d.rawYards) && d.rawYards > 0;
  const empty: CaddieDecision = {
    id: opaqueDecisionId(input),
    scope: { ...input.scope },
    status: 'unavailable',
    clubId: null,
    clubLabel: null,
    action: 'Set your shot distance',
    reason: 'Pick a wide landing area. Enter the yards from your ball to that spot.',
    rawYards: rawValid ? d!.rawYards : null,
    adjustedYards: null,
    aim: null,
    sampleCount: 0,
    observedBand: null,
    evidence: [],
  };
  if (d?.evidence.raw.source === 'gps' && d.unavailableReasons.raw)
    return { ...empty, action: 'Check GPS distance', reason: d.unavailableReasons.raw };
  if (
    rawValid &&
    d &&
    input.numbers &&
    !input.forcedCarry &&
    d.target.id &&
    d.target.id === input.scope.targetId
  ) {
    const card = d.context === 'holeCard' && d.target.kind === 'hole' && d.evidence.raw.source === 'card';
    const shot =
      d.context === 'shot' &&
      ((d.target.kind === 'manual' && d.evidence.raw.source === 'manual') ||
        (d.target.kind === 'green' && d.evidence.raw.source === 'gps' && input.gpsTargetVerified));
    if (card || shot) {
      const { adjustedYards, note } = stockConditions(d);
      const stock = stockCall(
        input.numbers.filter((n) => !input.candidateClubIds || input.candidateClubIds.includes(n.clubId)),
        adjustedYards ?? d.rawYards,
        card,
      );
      if (stock) {
        // The gap to an adjusted target is not a prediction of remaining ground yards.
        const pick = { ...stock, reason: adjustedYards == null ? stock.reason + ' ' + note : note };
        return {
          ...empty,
          adjustedYards,
          pick,
          status: 'preliminary',
          clubId: pick.clubId,
          clubLabel: pick.label,
          aim: pick.aim,
          action: pick.label + ' · ' + pick.aim,
          reason:
            (card ? 'Tee plan · card yardage. ' : '') + pick.yards + ' yd ' + pick.basis + '. ' + pick.reason,
          evidence: [
            card ? 'Planning from the tee.' : 'Using your shot distance.',
            'Check any carry over trouble separately.',
          ],
        };
      }
    }
  }
  if (
    !rawValid ||
    !d ||
    d.context !== 'shot' ||
    d.target.kind === 'unknown' ||
    !d.target.id.trim() ||
    d.target.id !== input.scope.targetId ||
    (d.evidence.raw.source !== 'manual' && d.evidence.raw.source !== 'gps') ||
    (d.evidence.raw.source === 'gps' && !input.gpsTargetVerified)
  )
    return empty;
  const adjustedYards = d.playsLikeYards;
  const target = adjustedYards ?? d.rawYards;
  const evidence = [
    `${d.evidence.raw.source === 'manual' ? 'Manual' : 'GPS'} distance: ${Math.round(d.rawYards)} yards.`,
    adjustedYards == null
      ? `Unadjusted: ${d.missing.map(item => item === 'elevation' ? 'slope' : item).join(', ') || 'conditions unavailable'}.`
      : `Estimated ${Math.round(adjustedYards)} yards (${d.modelVersion}).`,
    ...d.limitations,
  ];
  const aim = input.aim?.verified && input.aim.targetId === d.target.id ? input.aim.label : null;
  const known = { ...empty, adjustedYards, aim, evidence };
  if (d.target.kind === 'hazard' && !input.forcedCarry)
    return {
      ...known,
      action: 'Verify the carry',
      reason: 'A hazard target needs verified carry evidence before any club can be called.',
    };
  if (d.rawYards <= 40) {
    // Wedge matrix numbers are entered carries, not a license for hazard clearance.
    if (input.forcedCarry)
      return {
        ...known,
        action: 'Verify the carry',
        reason: 'A wedge matrix alone cannot establish hazard clearance.',
      };
    const call = shortShotCall(
      d.rawYards,
      (input.wedges ?? []).filter((w) => !input.candidateClubIds || input.candidateClubIds.includes(w.clubId)),
    );
    return {
      ...known,
      status: call.clubId ? 'preliminary' : 'unavailable',
      clubId: call.clubId,
      clubLabel: call.clubLabel,
      action: call.clubLabel
        ? `${call.clubLabel} · ${call.length?.replace(/_/g, ' ')}`
        : 'Add a measured wedge carry',
      reason: call.reason,
    };
  }
  let eligible = eligibleProfiles(input);
  if (input.forcedCarry) {
    const carry = input.forcedCarry;
    const adjusted = carry.adjustedCarry;
    const verified =
      carry.geometryVerified &&
      carry.currentBallVerified &&
      adjusted.context === 'shot' &&
      JSON.stringify(adjusted) === JSON.stringify(d) &&
      adjusted.target.kind === 'hazard' &&
      adjusted.target.id === input.scope.targetId &&
      adjusted.playsLikeYards != null &&
      adjusted.missing.length === 0 &&
      !Object.values(adjusted.evidence).some((e) => e.source === 'legacy') &&
      adjusted.evidence.elevation.targetId === adjusted.target.id;
    if (!verified || input.metric !== 'carry')
      return {
        ...known,
        action: 'Verify the carry',
        reason:
          'Verified hazard geometry, current-ball distance and target conditions are required. Total distance cannot establish carry clearance.',
      };
    eligible = eligible.filter(
      (p) =>
        p.swingMode !== 'starter' &&
        p.metric === 'carry' &&
        independentlyMeasuredCount(p) >= FORCED_CARRY_MINIMUM &&
        p.environment === carry.environment &&
        p.swingMode === carry.swingMode &&
        p.measured!.minimumYards > adjusted.playsLikeYards! + FORCED_CARRY_MARGIN_YARDS,
    );
  }
  rankProfiles(eligible, target);
  const winner = eligible[0];
  if (!winner)
    return {
      ...known,
      action: input.forcedCarry ? 'Verify the carry' : 'Add measured carries for club advice',
      reason: input.forcedCarry
        ? 'No comparable sample meets the carry evidence gate. Verify the hazard; no safe layup is inferred.'
        : 'Start with a comfortable swing to an open spot. Add one measured carry for a club pick.',
    };
  const gap = Math.abs(winner.stockYards - target);
  if (gap > 15)
    return {
      ...known,
      action: 'No measured club matches',
      reason: 'No measured stock is within 15 yards. A partial swing distance is not inferred.',
    };
  const count = independentlyMeasuredCount(winner);
  const starter = winner.swingMode === 'starter';
  const preliminary =
    starter ||
    count < 8 ||
    winner.confidence === 'limited' ||
    winner.confidence === 'insufficient' ||
    gap > 8 ||
    adjustedYards == null ||
    Object.values(d.evidence).some((e) => e.source === 'legacy');
  return {
    ...known,
    status: preliminary ? 'preliminary' : 'recommend',
    clubId: winner.clubId,
    clubLabel: winner.clubLabel,
    action: `${winner.clubLabel}${aim ? ` · ${aim}` : ''}`,
    reason: input.forcedCarry
      ? 'Measured sample supports this carry; not guaranteed.'
      : count < 5 || starter
        ? `Tentative · ${count} ${winner.environment} ${count === 1 ? 'shot' : 'shots'}, ${Math.round(winner.stockYards)} yards ${winner.metric}.${adjustedYards == null ? ' Unadjusted.' : ''}`
        : `${preliminary ? 'Preliminary' : 'Measured'} ${winner.metric} matches the ${adjustedYards == null ? 'unadjusted' : 'estimated'} target.`,
    sampleCount: count,
    observedBand: count < 5 ? null : { p20: winner.p20, p50: winner.p50, p80: winner.p80, metric: winner.metric },
    evidence: [
      ...evidence,
      `${count} ${winner.environment} ${count === 1 ? 'reading' : 'readings'} · ${starter ? 'swing type unverified' : winner.swingMode}.`,
      ...(count < 5
        ? ['Too few shots to show a reliable spread.']
        : ['Observed P20/P50/P80 is not a success probability.']),
      ...(input.forcedCarry
        ? [
            `Observed minimum exceeds required carry plus ${FORCED_CARRY_MARGIN_YARDS} yards. The ${FORCED_CARRY_MINIMUM}-shot floor and margin are provisional, not a guarantee.`,
          ]
        : []),
    ],
  };
}

function eligibleProfiles(input: Pick<CaddieDecisionInput, 'candidateClubIds' | 'profiles' | 'metric'>) {
  const allow = input.candidateClubIds ? new Set(input.candidateClubIds) : null;
  return input.profiles.filter(
    (p) =>
      p.metric === input.metric &&
      independentlyMeasuredCount(p) >= 1 &&
      Number.isFinite(p.stockYards) &&
      p.stockYards > 0 &&
      Number.isFinite(p.iqr) &&
      p.dispersionKnown &&
      Number.isFinite(p.p20) &&
      Number.isFinite(p.p50) &&
      Number.isFinite(p.p80) &&
      p.p20 <= p.p50 &&
      p.p50 <= p.p80 &&
      (!allow || allow.has(p.clubId)),
  );
}

function rankProfiles(eligible: DistanceProfile[], target: number) {
  // A single reading has zero observed spread. Don't mistake that for perfect consistency.
  const cost = (p: DistanceProfile) =>
    Math.abs(p.stockYards - target) +
    Math.min(5, p.iqr * 0.1) +
    Math.max(0, 5 - independentlyMeasuredCount(p)) +
    (p.swingMode === 'starter' ? 3 : 0);
  eligible.sort(
    (a, b) =>
      Number(Math.abs(a.stockYards - target) > 15) - Number(Math.abs(b.stockYards - target) > 15) ||
      cost(a) - cost(b) ||
      a.clubLabel.localeCompare(b.clubLabel) ||
      a.environment.localeCompare(b.environment),
  );
}

// A tee estimate is useful for comparing stock carries, never as a verified ball distance.
export function planningCarry(
  input: Pick<CaddieDecisionInput, 'candidateClubIds' | 'profiles' | 'policy'>,
  yards: number,
  hazardous: boolean,
) {
  if (hazardous || !Number.isFinite(yards) || yards <= 40) return null;
  const candidates = eligibleProfiles({ ...input, metric: 'carry' });
  rankProfiles(candidates, yards);
  const p = candidates[0];
  if (!p || Math.abs(p.stockYards - yards) > 15) return null;
  const count = independentlyMeasuredCount(p);
  return {
    clubId: p.clubId,
    label: p.clubLabel,
    environment: p.environment,
    count,
    carry: p.stockYards,
    swingUnverified: p.swingMode === 'starter',
    band: count >= 5 && p.swingMode !== 'starter' ? { low: p.p20, carry: p.stockYards, high: p.p80 } : null,
  };
}

// Only the two measured choices and modeled leave travel beyond the planner.
type PlanningCarry = NonNullable<ReturnType<typeof planningCarry>>;
export interface TeePlan {
  first: PlanningCarry;
  second: PlanningCarry;
  leave: number;
  tentative: boolean;
}

export function withTeePlan(card: CaddieDecision, teePlan: TeePlan): CaddieDecision {
  if (!card.rawYards || !card.scope.targetId.endsWith(':card') || card.status === 'restricted') return card;
  const { first, second, leave, tentative } = teePlan;
  const aim = tentative ? 'Tentative lay-up estimate' : 'Lay-up estimate';
  const readings = (p: PlanningCarry) =>
    p.count + (p.count === 1 ? ' shot' : ' shots') +
    (p.swingUnverified ? ', swing type unverified' : '');
  const basis = 'measured carry (' + readings(first) + ')';
  const detail = [
    'About ' + leave + ' yd left to center.',
    second.label + ' carries ' + Math.round(second.carry) + ' yd (' + readings(second) + ').',
    'Based on ' + first.environment + ' readings. Check hazards and the lie before each shot.',
  ].join(' ');
  return {
    ...card,
    id: card.id + '-layup',
    teePlan,
    status: 'preliminary',
    clubId: first.clubId,
    clubLabel: first.label,
    aim,
    action: 'Tee plan · ' + first.label + ' · ' + aim,
    reason: Math.round(first.carry) + ' yd ' + basis + '. ' + detail,
    pick: {
      clubId: first.clubId, label: first.label, yards: Math.round(first.carry),
      metric: 'carry', source: 'measured', fromTee: true, basis, aim, reason: detail,
    },
    sampleCount: first.count,
    observedBand: null,
    adjustedYards: null,
    evidence: ['Modeled tee to center. Distance match only.'],
  };
}
