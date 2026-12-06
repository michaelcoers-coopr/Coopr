import type { LatLon } from '@coopr/domain';
import { bearingDegrees } from './geo';
import type { DistanceProfile } from './profile';
import { median, quantileType7 } from './stats';

import { calculateDistance, type PlaysLikeInput, type DistanceResult } from './distance-model';
export { PLAYS_LIKE_RULES } from './distance-model';
export type { PlaysLikeInput, PlaysLikeTerm, PlaysLikeResult } from './distance-model';

function roundTenth(value: number): number { return Math.round(value * 10) / 10; }

/** Compatibility adapter: a single shot retains its 500-yard range. */
export function playsLike(input: PlaysLikeInput): DistanceResult | { error: string } {
  return calculateDistance({ ...input, context: 'shot' });
}

/** Positive means the wind is in the face along the shot. Wind-from is meteorological degrees. */
export function headwindMph(input: { windFromDeg: number; windMph: number; shotBearingDeg: number }): number | null {
  if (!Number.isFinite(input.windMph) || input.windMph < 0 || input.windMph > 120) return null;
  if (!Number.isFinite(input.windFromDeg) || !Number.isFinite(input.shotBearingDeg)) return null;
  const delta = ((input.shotBearingDeg - input.windFromDeg) * Math.PI) / 180;
  const projected = input.windMph * Math.cos(delta);
  return Math.abs(projected) < 1e-10 ? 0 : projected;
}

export function elevationChangeFeet(playerMeters: number, targetMeters: number): number | null {
  if (!Number.isFinite(playerMeters) || !Number.isFinite(targetMeters)) return null;
  return (targetMeters - playerMeters) * 3.280839895;
}

export function openMeteoCurrentUrl(lat: number, lon: number): string {
  const query = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: 'temperature_2m,surface_pressure,wind_speed_10m,wind_direction_10m',
    temperature_unit: 'fahrenheit',
    wind_speed_unit: 'mph',
    timeformat: 'unixtime',
  });
  return `https://api.open-meteo.com/v1/forecast?${query}`;
}

export function openMeteoElevationUrl(points: readonly LatLon[]): string {
  return `https://api.open-meteo.com/v1/elevation?latitude=${points.map((point) => point.lat).join(',')}&longitude=${points.map((point) => point.lon).join(',')}`;
}

export interface OpenMeteoCurrent {
  observedAt?: number | null;
  temperatureF: number;
  windMph: number;
  windFromDeg: number;
  /** Millibars. Null when the feed leaves it out. Not a plays-like term. */
  surfacePressureHpa: number | null;
}

export function parseOpenMeteoCurrent(payload: unknown): OpenMeteoCurrent | { error: string } {
  if (typeof payload !== 'object' || payload === null) return { error: 'Weather was not JSON.' };
  const current = (payload as { current?: unknown }).current;
  if (typeof current !== 'object' || current === null) return { error: 'Weather had no current observation.' };
  const row = current as { time?: unknown; temperature_2m?: unknown; wind_speed_10m?: unknown; wind_direction_10m?: unknown; surface_pressure?: unknown };
  if (typeof row.temperature_2m !== 'number' || typeof row.wind_speed_10m !== 'number' || typeof row.wind_direction_10m !== 'number') {
    return { error: 'Weather left out temperature or wind. Nothing was filled in.' };
  }
  if (![row.temperature_2m, row.wind_speed_10m, row.wind_direction_10m].every(Number.isFinite)) return { error: 'Weather contains an invalid observation.' };
  const pressure = typeof row.surface_pressure === 'number' && Number.isFinite(row.surface_pressure) ? row.surface_pressure : null;
  return { observedAt: typeof row.time === 'number' && Number.isFinite(row.time) ? row.time * 1000 : null,
    temperatureF: row.temperature_2m, windMph: row.wind_speed_10m, windFromDeg: row.wind_direction_10m, surfacePressureHpa: pressure };
}

export function parseOpenMeteoElevation(payload: unknown): { meters: number[] } | { error: string } {
  if (typeof payload !== 'object' || payload === null) return { error: 'Elevation was not JSON.' };
  const elevation = (payload as { elevation?: unknown }).elevation;
  if (!Array.isArray(elevation) || elevation.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
    return { error: 'Elevation was missing. Nothing was filled in.' };
  }
  return { meters: elevation as number[] };
}

export interface MissMark {
  side: 'left' | 'right' | 'fairway' | 'short' | 'hazard' | 'none';
  /** Positive is right. Null when the miss was tagged without a yardage. */
  sideYards: number | null;
}

export interface MissReport {
  left: number;
  right: number;
  sampleSize: number;
  side: 'left' | 'right' | 'unknown';
  /** Yards to move the aim. Negative is left. Null when fewer than five measured sides exist. */
  aimOffsetYards: number | null;
  note: string;
}

export function missReport(marks: readonly MissMark[]): MissReport {
  const left = marks.filter((mark) => mark.side === 'left').length;
  const right = marks.filter((mark) => mark.side === 'right').length;
  const sided = left + right;
  const side: MissReport['side'] = sided >= 3 && left !== right ? (left > right ? 'left' : 'right') : 'unknown';
  const yards = marks.map((mark) => mark.sideYards).filter((value): value is number => value != null && Number.isFinite(value) && Math.abs(value) <= 80);
  let aimOffsetYards: number | null = null;
  let note = `Miss side is ${side} from ${left} left and ${right} right out of ${marks.length} shots.`;
  if (yards.length >= 5) {
    const pattern = median(yards);
    aimOffsetYards = roundTenth(-pattern);
    const way = aimOffsetYards < -0.5 ? 'left' : aimOffsetYards > 0.5 ? 'right' : 'on the target';
    note += ` The median miss is ${roundTenth(pattern)} yards ${pattern > 0 ? 'right' : pattern < 0 ? 'left' : 'on line'} from ${yards.length} measured sides. Aim offset is ${Math.abs(aimOffsetYards)} yards ${way}. This is the pattern, not a new measurement.`;
  } else {
    note += ' No yard offset is stored until five measured sides exist.';
  }
  if (side === 'unknown' && yards.length < 5) note = `Miss side is unknown. ${left} left and ${right} right out of ${marks.length} shots. No yard offset is stored.`;
  return { left, right, sampleSize: marks.length, side, aimOffsetYards, note };
}

export const WEDGE_LENGTHS = ['full', 'three_quarter', 'half'] as const;
export type WedgeLength = (typeof WEDGE_LENGTHS)[number];

/** Full-swing stocks are not used at or inside this distance. */
export const SHORT_SHOT_YARDS = 40;
/** A stored wedge carry farther than this from the shot is not called. */
export const WEDGE_REACH_YARDS = 15;

export interface ShortShotCell {
  clubId: string;
  clubLabel: string;
  length: WedgeLength;
  carryYards: number | null;
}

export interface ShortShotCall {
  clubId: string | null;
  clubLabel: string | null;
  length: WedgeLength | null;
  carryYards: number | null;
  gapYards: number | null;
  reason: string;
}

/**
 * Inside 40 yards the call comes only from stored wedge-matrix carries.
 * A full-swing total or carry is not consulted. An empty matrix stays empty.
 */
/** A typed shot. Zero, blank, and negative are not distances and are not stored. */
export function acceptShotYards(raw: number): number | { error: string } {
  if (!Number.isFinite(raw)) return { error: 'The shot needs a number. Nothing was saved.' };
  if (raw <= 0) return { error: 'The shot has to be more than 0. Nothing was saved.' };
  return raw;
}

export function shortShotCall(targetYards: number, cells: readonly ShortShotCell[]): ShortShotCall {
  const empty: ShortShotCall = { clubId: null, clubLabel: null, length: null, carryYards: null, gapYards: null, reason: '' };
  if (!Number.isFinite(targetYards) || targetYards <= 0) {
    return { ...empty, reason: 'That is not a shot distance. A full-swing stock is not used.' };
  }
  if (targetYards > SHORT_SHOT_YARDS) {
    return { ...empty, reason: 'A full-swing stock is still the call past 40 yards.' };
  }
  const usable = cells.filter((cell) => cell.carryYards != null && Number.isFinite(cell.carryYards) && cell.carryYards > 0);
  if (usable.length === 0) {
    return { ...empty, reason: 'No wedge carry is stored. A full-swing stock is not used inside 40 yards.' };
  }
  const ranked = [...usable].sort((a, b) => {
    const gap = Math.abs(a.carryYards! - targetYards) - Math.abs(b.carryYards! - targetYards);
    if (gap !== 0) return gap;
    return a.clubLabel.localeCompare(b.clubLabel);
  });
  const best = ranked[0]!;
  const gapYards = roundTenth(Math.abs(best.carryYards! - targetYards));
  if (gapYards > WEDGE_REACH_YARDS) {
    return {
      ...empty,
      gapYards,
      reason: `No stored wedge carry is within ${WEDGE_REACH_YARDS} yards of ${roundTenth(targetYards)}. The closest is ${best.clubLabel} ${best.length.replace(/_/g, ' ')} at ${best.carryYards}. A full-swing stock is not used.`,
    };
  }
  return {
    clubId: best.clubId,
    clubLabel: best.clubLabel,
    length: best.length,
    carryYards: best.carryYards,
    gapYards,
    reason: `${best.clubLabel} ${best.length.replace(/_/g, ' ')} carry ${best.carryYards} is a stored wedge matrix number, ${gapYards} yards from the shot.`,
  };
}

export function wedgeCarry(raw: number | null): number | null | { error: string } {
  if (raw == null) return null;
  if (!Number.isFinite(raw) || raw <= 0 || raw > 180) return { error: 'A wedge carry stays empty unless it is above 0 and at most 180 yards.' };
  return roundTenth(raw);
}

export interface DispersionShape {
  metric: 'carry' | 'total';
  centerYards: number;
  alongYards: number;
  sampleSize: number;
  note: string;
}

/** Half the P20–P80 gap. A reported average with no dispersion returns null. */
export function dispersionShape(profile: Pick<DistanceProfile, 'metric' | 'dispersionKnown' | 'p20' | 'p80' | 'stockYards' | 'sampleSize'> | null): DispersionShape | null {
  if (!profile || !profile.dispersionKnown) return null;
  if (!Number.isFinite(profile.p20) || !Number.isFinite(profile.p80) || profile.p80 < profile.p20) return null;
  const alongYards = roundTenth((profile.p80 - profile.p20) / 2);
  return {
    metric: profile.metric,
    centerYards: profile.stockYards,
    alongYards,
    sampleSize: profile.sampleSize,
    note: `${profile.metric} dispersion is ${alongYards} yards either side of the median, from ${profile.sampleSize} shots. Width is separate and is not invented.`,
  };
}

/** Half the P20–P80 of measured side yards. Null below five samples. */
export function lateralSpreadYards(sideYards: readonly number[]): number | null {
  const yards = sideYards.filter((value) => Number.isFinite(value) && Math.abs(value) <= 80);
  if (yards.length < 5) return null;
  return roundTenth(Math.max(0, (quantileType7(yards, 0.8) - quantileType7(yards, 0.2)) / 2));
}

export interface DebriefHole {
  hole: number;
  strokes: number;
  par: number;
  over: number;
}

/** The hole most over par. Ties take the earlier hole. A blank score is not zero. */
export function debriefTarget(holes: readonly { hole: number; strokes: number | null; par: number | null }[]): DebriefHole | null {
  const over = holes.flatMap((hole) => {
    if (hole.strokes == null || hole.par == null) return [];
    const diff = hole.strokes - hole.par;
    if (diff <= 0) return [];
    return [{ hole: hole.hole, strokes: hole.strokes, par: hole.par, over: diff }];
  });
  over.sort((a, b) => b.over - a.over || a.hole - b.hole);
  return over[0] ?? null;
}

export function debriefNote(choice: 'plan' | 'swing', target: DebriefHole): string {
  const reason = choice === 'plan' ? 'the plan' : 'the swing';
  return `Hole ${target.hole} was ${target.over} over par. You called it ${reason}. The score was not changed.`;
}

export interface DebriefAnswer {
  hole: number;
  choice: 'plan' | 'swing';
  note: string;
}

/** Keep one answer per hole. A later hole does not erase an earlier one, and the score is untouched. */
export function rememberDebrief(existing: readonly DebriefAnswer[], next: DebriefAnswer): DebriefAnswer[] {
  return [...existing.filter((item) => item.hole !== next.hole), next].sort((a, b) => a.hole - b.hole);
}

export function shotBearing(line: readonly LatLon[]): number | null {
  const start = line[0];
  const end = line[line.length - 1];
  if (!start || !end) return null;
  return bearingDegrees(start, end);
}
