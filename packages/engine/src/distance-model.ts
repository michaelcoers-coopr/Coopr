/** Provisional engineering heuristic, not a calibrated ball-flight model. */
export const DISTANCE_MODEL_VERSION = 'coopr-distance-v1' as const;
export const PLAYS_LIKE_RULES = {
  windFractionPerMph: 0.01,
  tailwindFractionPerMph: 0.005,
  yardsPerFoot: 1 / 3,
  temperatureReferenceF: 75,
  yardsPer10FAt250: 2,
  referenceDistance: 250,
  maxWindFraction: 0.4,
  maxWindMph: 80,
  maxElevationFeet: 400,
  minTemperatureF: -20,
  maxTemperatureF: 130,
} as const;

export type DistanceContext = 'shot' | 'holeCard';
export interface DistanceEvidence {
  source: 'card' | 'manual' | 'gps' | 'weather' | 'terrain' | 'legacy';
  /** Observation time, not request completion time. Milliseconds since epoch. */
  observedAt?: number | null;
  provider?: string;
  /** Bind target-dependent inputs to the actual target, never a nearby hazard. */
  targetId?: string;
}
export interface DistanceTarget {
  id: string;
  kind: 'hole' | 'green' | 'hazard' | 'manual' | 'unknown';
}
export interface PlaysLikeInput {
  rawYards: number;
  /** Already projected along the shot: positive headwind, negative tailwind. */
  headwindMph: number | null;
  /** Target height minus origin height. Null when target-specific height is absent. */
  elevationFeet: number | null;
  temperatureF: number | null;
}
export interface DistanceInput extends PlaysLikeInput {
  context: DistanceContext;
  target?: DistanceTarget;
  evidence?: Partial<Record<'raw' | 'wind' | 'elevation' | 'temperature', DistanceEvidence>>;
  /** Supply when timestamped evidence is used; omitted legacy callers remain unverified. */
  now?: number;
}
export interface PlaysLikeTerm { yards: number; note: string }
export interface PlaysLikeResult {
  rawYards: number;
  playsLikeYards: number | null;
  wind: PlaysLikeTerm | null;
  elevation: PlaysLikeTerm | null;
  temperature: PlaysLikeTerm | null;
  missing: string[];
}
export interface DistanceResult extends PlaysLikeResult {
  modelVersion: typeof DISTANCE_MODEL_VERSION;
  context: DistanceContext;
  target: DistanceTarget;
  evidence: Record<'raw' | 'wind' | 'elevation' | 'temperature', DistanceEvidence>;
  unavailableReasons: Partial<Record<'raw' | 'wind' | 'elevation' | 'temperature' | 'result', string>>;
  /** Legacy adapters carry no observation/target proof and cannot grant stronger advice. */
  limitations: string[];
}
export const DISTANCE_FRESHNESS_MS = { gps: 30_000, weather: 15 * 60_000 } as const;

function unavailable(e: DistanceEvidence, target: DistanceTarget, now: number | undefined): string | null {
  if (e.targetId != null && e.targetId !== target.id) return 'Input belongs to a different target.';
  const maxAge = e.source === 'gps' || e.source === 'weather' ? DISTANCE_FRESHNESS_MS[e.source] : null;
  if (maxAge != null) {
    if (now == null || !Number.isFinite(now) || e.observedAt == null || !Number.isFinite(e.observedAt)) return 'Observation time is unknown.';
    if (e.observedAt > now || now - e.observedAt >= maxAge) return 'Observation is stale or dated in the future.';
  }
  return null;
}

/** The sole distance math. Values stay unrounded until a UI/voice display boundary. */
export function calculateDistance(input: DistanceInput): DistanceResult | { error: string } {
  const maximum = input.context === 'holeCard' ? 700 : 500;
  if (!Number.isFinite(input.rawYards) || input.rawYards <= 0 || input.rawYards > maximum) {
    return { error: `Plays-like needs a raw distance above 0 and at most ${maximum} yards.` };
  }
  const target = input.target ?? { id: 'unknown', kind: 'unknown' as const };
  const evidence = {
    raw: input.evidence?.raw ?? { source: 'legacy' as const },
    wind: input.evidence?.wind ?? { source: 'legacy' as const },
    elevation: input.evidence?.elevation ?? { source: 'legacy' as const },
    temperature: input.evidence?.temperature ?? { source: 'legacy' as const },
  };
  const missing: string[] = [];
  const unavailableReasons: DistanceResult['unavailableReasons'] = {};
  for (const key of ['raw', 'wind', 'elevation', 'temperature'] as const) {
    const reason = unavailable(evidence[key], target, input.now);
    if (reason) unavailableReasons[key] = reason;
  }
  if (evidence.elevation.source !== 'legacy'
    && (!evidence.elevation.targetId || target.kind === 'unknown' || !target.id.trim())) {
    unavailableReasons.elevation = 'Target-specific elevation has not been established.';
  }
  if (unavailableReasons.raw) missing.push('distance');
  const known = (key: 'wind' | 'elevation' | 'temperature', value: number | null): value is number => {
    if (value == null || !Number.isFinite(value)) unavailableReasons[key] = 'Input is unknown or invalid.';
    if (unavailableReasons[key]) { missing.push(key); return false; }
    return true;
  };
  let wind: PlaysLikeTerm | null = null;
  let elevation: PlaysLikeTerm | null = null;
  let temperature: PlaysLikeTerm | null = null;
  if (known('wind', input.headwindMph)) {
    const mph = Math.max(-80, Math.min(80, input.headwindMph));
    const coefficient = mph < 0 ? PLAYS_LIKE_RULES.tailwindFractionPerMph : PLAYS_LIKE_RULES.windFractionPerMph;
    const cap = input.rawYards * PLAYS_LIKE_RULES.maxWindFraction;
    const yards = Math.max(-cap, Math.min(cap, input.rawYards * coefficient * mph));
    wind = { yards, note: `${mph < 0 ? 'Tailwind: 0.5%' : 'Headwind: 1%'} of raw distance per along-shot mph, capped at 40%. Crosswind adds nothing.` };
  }
  if (known('elevation', input.elevationFeet)) {
    const feet = Math.max(-400, Math.min(400, input.elevationFeet));
    elevation = { yards: feet / 3, note: `${feet < 0 ? 'Downhill' : 'Uphill'}: 1 yard per 3 feet of target-specific height. A rule of thumb, not a survey.` };
  }
  if (known('temperature', input.temperatureF)) {
    const temp = Math.max(-20, Math.min(130, input.temperatureF));
    temperature = { yards: (75 - temp) / 10 * 2 * input.rawYards / 250, note: 'Relative to 75°F: colder adds, warmer subtracts; 2 yards per 10°F at 250 yards. Provisional, not player-calibrated.' };
  }
  let playsLikeYards = missing.length === 0 && wind && elevation && temperature ? input.rawYards + wind.yards + elevation.yards + temperature.yards : null;
  if (playsLikeYards != null && playsLikeYards <= 0) {
    playsLikeYards = null;
    missing.push('result');
    unavailableReasons.result = 'Adjustments are outside a usable positive-distance result.';
  }
  const limitations = ['Estimated heuristic; not calibrated for shot type, pressure or player baseline.'];
  if (Object.values(evidence).some(e => e.source === 'legacy')) limitations.push('Legacy input provenance and observation time are unverified.');
  if (input.context === 'holeCard') limitations.push('Hole-card overview, not current-ball position or measured carry.');
  return { modelVersion: DISTANCE_MODEL_VERSION, context: input.context, target, evidence, rawYards: input.rawYards, playsLikeYards, wind, elevation, temperature, missing, unavailableReasons, limitations };
}

/** Shared whole-yard display boundary; never feed this rounded value back into math. */
export function displayDistanceYards(value: number | null): number | null {
  return value != null && Number.isFinite(value) ? Math.round(value) : null;
}
