import type { DistanceMetric, EnvironmentName } from '@coopr/domain';
import type { DistanceResult } from './distance-model';
import { adviceMode, type RoundAdvicePolicy } from './advice-policy';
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
  sampleCount: number;
  observedBand: { p20: number; p50: number; p80: number; metric: DistanceMetric } | null;
  evidence: string[];
}

/** Identity changes with context and all decision inputs, including restrictions. */
export function decisionIdentity(input: CaddieDecisionInput): string {
  return JSON.stringify([input.scope, adviceMode(input.policy), input.distance, input.metric,
    input.profiles, input.candidateClubIds, input.wedges, input.gpsTargetVerified, input.forcedCarry, input.aim]);
}

function opaqueDecisionId(input: CaddieDecisionInput): string {
  // UI reference only, never an authorization token. Keep restricted inputs out of output IDs.
  let hash = 2166136261;
  for (const char of decisionIdentity(input)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return `decision-${(hash >>> 0).toString(16)}`;
}

export function independentlyMeasuredCount(profile: DistanceProfile): number {
  const m = profile.measured;
  if (profile.reported || profile.blended || !m?.comparable || !m.observationIds
    || !Number.isSafeInteger(m.sampleSize) || m.sampleSize < 1 || m.sampleSize !== profile.sampleSize
    || m.observationIds.length !== m.sampleSize || new Set(m.observationIds).size !== m.sampleSize
    || m.observationIds.some(id => !id.trim()) || !Number.isFinite(m.minimumYards) || m.minimumYards <= 0) return 0;
  return m.sampleSize;
}

export const FORCED_CARRY_MINIMUM = 14;
export const FORCED_CARRY_MARGIN_YARDS = 5;

/** One deterministic decision, reused by UI and language surfaces. No network or clock. */
export function buildCaddieDecision(input: CaddieDecisionInput): CaddieDecision {
  const d = input.distance;
  const mode = adviceMode(input.policy);
  const rawValid = d != null && !d.unavailableReasons.raw && Number.isFinite(d.rawYards) && d.rawYards > 0;
  const empty: CaddieDecision = {
    id: opaqueDecisionId(input), scope: { ...input.scope }, status: 'unavailable', clubId: null, clubLabel: null,
    action: 'Set your shot distance', reason: 'A current shot distance is needed for club advice.',
    rawYards: rawValid ? d!.rawYards : null, adjustedYards: null, aim: null, sampleCount: 0, observedBand: null, evidence: [],
  };
  if (mode !== 'practice') return {
    ...empty, status: 'restricted', rawYards: mode === 'devices_prohibited' ? null : empty.rawYards,
    action: mode === 'devices_prohibited' ? 'Distance devices prohibited' : 'Distance only',
    reason: mode === 'devices_prohibited' ? 'Follow the committee’s device restriction.' : 'Club, aim and adjusted-distance advice is disabled for this round.',
  };
  if (!rawValid || !d || d.context !== 'shot' || d.target.kind === 'unknown' || !d.target.id.trim() || d.target.id !== input.scope.targetId
    || (d.evidence.raw.source !== 'manual' && d.evidence.raw.source !== 'gps')
    || (d.evidence.raw.source === 'gps' && !input.gpsTargetVerified)) return empty;
  const adjustedYards = d.playsLikeYards;
  const target = adjustedYards ?? d.rawYards;
  const evidence = [
    `${d.evidence.raw.source === 'manual' ? 'Manual' : 'GPS'} distance: ${Math.round(d.rawYards)} yards.`,
    adjustedYards == null ? `Unadjusted: ${d.missing.join(', ') || 'conditions unavailable'}.` : `Estimated ${Math.round(adjustedYards)} yards (${d.modelVersion}).`,
    ...d.limitations,
  ];
  const aim = input.aim?.verified && input.aim.targetId === d.target.id ? input.aim.label : null;
  const known = { ...empty, adjustedYards, aim, evidence };
  if (d.target.kind === 'hazard' && !input.forcedCarry) return { ...known, action: 'Verify the carry', reason: 'A hazard target needs verified carry evidence before any club can be called.' };
  if (d.rawYards <= 40) {
    // Wedge matrix numbers are entered carries, not a license for hazard clearance.
    if (input.forcedCarry) return { ...known, action: 'Verify the carry', reason: 'A wedge matrix alone cannot establish hazard clearance.' };
    const call = shortShotCall(d.rawYards, (input.wedges ?? []).filter(w => !input.candidateClubIds || input.candidateClubIds.includes(w.clubId)));
    return { ...known, status: call.clubId ? 'preliminary' : 'unavailable', clubId: call.clubId, clubLabel: call.clubLabel,
      action: call.clubLabel ? `${call.clubLabel} · ${call.length?.replace(/_/g, ' ')}` : 'Add a measured wedge carry', reason: call.reason };
  }
  const allow = input.candidateClubIds ? new Set(input.candidateClubIds) : null;
  let eligible = input.profiles.filter(p => p.metric === input.metric && independentlyMeasuredCount(p) >= 5
    && Number.isFinite(p.stockYards) && p.stockYards > 0 && Number.isFinite(p.iqr)
    && p.dispersionKnown && Number.isFinite(p.p20) && Number.isFinite(p.p50) && Number.isFinite(p.p80)
    && p.p20 <= p.p50 && p.p50 <= p.p80 && (!allow || allow.has(p.clubId)));
  if (input.forcedCarry) {
    const carry = input.forcedCarry;
    const adjusted = carry.adjustedCarry;
    const verified = carry.geometryVerified && carry.currentBallVerified && adjusted.context === 'shot'
      && JSON.stringify(adjusted) === JSON.stringify(d)
      && adjusted.target.kind === 'hazard' && adjusted.target.id === input.scope.targetId
      && adjusted.playsLikeYards != null && adjusted.missing.length === 0
      && !Object.values(adjusted.evidence).some(e => e.source === 'legacy')
      && adjusted.evidence.elevation.targetId === adjusted.target.id;
    if (!verified || input.metric !== 'carry') return { ...known, action: 'Verify the carry', reason: 'Verified hazard geometry, current-ball distance and target conditions are required. Total distance cannot establish carry clearance.' };
    eligible = eligible.filter(p => p.metric === 'carry' && independentlyMeasuredCount(p) >= FORCED_CARRY_MINIMUM
      && p.environment === carry.environment && p.swingMode === carry.swingMode
      && p.measured!.minimumYards > adjusted.playsLikeYards! + FORCED_CARRY_MARGIN_YARDS);
  }
  eligible.sort((a, b) => (Math.abs(a.stockYards - target) + a.iqr * .1) - (Math.abs(b.stockYards - target) + b.iqr * .1)
    || a.clubLabel.localeCompare(b.clubLabel) || a.environment.localeCompare(b.environment));
  const winner = eligible[0];
  if (!winner) return { ...known, action: input.forcedCarry ? 'Verify the carry' : 'Add measured carries for club advice',
    reason: input.forcedCarry ? 'No comparable sample meets the carry evidence gate. Verify the hazard; no safe layup is inferred.' : 'At least five distinct measured shots in one comparable profile are needed. Reported averages are not measured shots.' };
  const gap = Math.abs(winner.stockYards - target);
  if (gap > 15) return { ...known, action: 'No measured club matches', reason: 'No measured stock is within 15 yards. A partial swing distance is not inferred.' };
  const count = independentlyMeasuredCount(winner);
  const preliminary = count < 8 || winner.confidence === 'limited' || winner.confidence === 'insufficient' || gap > 8 || adjustedYards == null
    || Object.values(d.evidence).some(e => e.source === 'legacy');
  return { ...known, status: preliminary ? 'preliminary' : 'recommend', clubId: winner.clubId, clubLabel: winner.clubLabel,
    action: `${winner.clubLabel}${aim ? ` · ${aim}` : ''}`,
    reason: input.forcedCarry ? 'Measured sample supports this carry; not guaranteed.'
      : `${preliminary ? 'Preliminary' : 'Measured'} ${winner.metric} matches the ${adjustedYards == null ? 'unadjusted' : 'estimated'} target.`,
    sampleCount: count, observedBand: { p20: winner.p20, p50: winner.p50, p80: winner.p80, metric: winner.metric },
    evidence: [...evidence, `${count} distinct ${winner.environment} ${winner.swingMode} shots; observed P20/P50/P80, not a success probability.`,
      ...(input.forcedCarry ? [`Observed minimum exceeds required carry plus ${FORCED_CARRY_MARGIN_YARDS} yards. The ${FORCED_CARRY_MINIMUM}-shot floor and margin are provisional, not a guarantee.`] : [])],
  };
}
