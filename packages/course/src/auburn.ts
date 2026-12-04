import raw from './fixtures/auburn/course.json';
import { PLAYS_LIKE_RULES, headwindMph } from '@coopr/engine';

/**
 * Auburn Golf Course, Auburn, WA. The 2022 card has three tees: Blue, White, Gold.
 * There is no Black tee and no Red tee on that card. The pre-renovation Red card is not used.
 * Center yardages are the card. Front, back, hazards, and plays-like are modeled and labeled Estimated.
 */

export const AUBURN_TEE_KEYS = ['blue', 'white', 'gold'] as const;
export type AuburnTee = (typeof AUBURN_TEE_KEYS)[number];

export const DRAWER_STOPS = ['peek', 'half', 'full'] as const;
export type DrawerStop = (typeof DRAWER_STOPS)[number];

export interface AuburnTeeSet {
  key: AuburnTee;
  name: string;
  totalYards: number;
  role: string;
}

export interface AuburnNote {
  field: string;
  text: string;
  kind: string;
}

export interface AuburnHazard {
  kind: string;
  side: string;
  greenside: boolean;
  byTee: Partial<Record<AuburnTee, { reach: number; carry: number }>>;
}

export interface AuburnLanding {
  window_yd: number[];
  leaves_to_center_yd: number[];
  hazards_in_window: string[];
}

export interface AuburnHole {
  hole: number;
  par: number;
  /** Men's handicap row on the March 2022 card. Blue and White share it. */
  strokeIndex: number;
  /** Forward-tee handicap row on that card. It differs from the men's row on 11 holes. */
  strokeIndexGold: number;
  yards: Record<AuburnTee, number>;
  bearingDeg: number;
  bearingLabel: string;
  tip: string;
  secret: string;
  notes: AuburnNote[];
  elevationFt: number;
  slopeAdjustYd: number;
  lineYd: number;
  greenDepthYd: number;
  greenWidthYd: number;
  frontFromLineEndYd: number;
  backFromLineEndYd: number;
  hazards: AuburnHazard[];
  landing: Partial<Record<AuburnTee, AuburnLanding>> | null;
  windTypical: { season: string; effect: string }[];
}

export interface AuburnCourse {
  id: string;
  name: string;
  locality: string;
  region: string;
  address: string;
  par: number;
  latitude: number;
  longitude: number;
  timezone: string;
  osmTimestamp: string;
  attribution: { card: string; layout: string; osm: string; dem: string };
  tees: AuburnTeeSet[];
  localNotes: { text: string; kind: string }[];
  holes: AuburnHole[];
}

export const auburnCourse = raw as AuburnCourse;

export interface HoleDistances {
  center: number;
  front: number | null;
  back: number | null;
  /** Front and back come from the OpenStreetMap green, shifted onto the card yardage. */
  modeledLabel: 'Estimated';
}

function positiveYard(value: number): number | null {
  if (!Number.isFinite(value) || value <= 0 || value > 800) return null;
  return Math.round(value);
}

/** Card yardage is center. Front and back are the mapped green edges, shifted by how far this tee sits from the mapped line. */
export function distancesForTee(hole: AuburnHole, tee: AuburnTee): HoleDistances {
  const center = hole.yards[tee];
  const shift = center - hole.lineYd;
  return {
    center,
    front: positiveYard(hole.lineYd + hole.frontFromLineEndYd + shift),
    back: positiveYard(hole.lineYd + hole.backFromLineEndYd + shift),
    modeledLabel: 'Estimated',
  };
}

export function teeYardageTotal(tee: AuburnTee): number {
  return auburnCourse.holes.reduce((sum, hole) => sum + hole.yards[tee], 0);
}

/** Blue and White use the men's handicap. Gold uses the forward row printed under the Gold yards. */
export function strokeIndexFor(hole: AuburnHole, tee: AuburnTee): number {
  return tee === 'gold' ? hole.strokeIndexGold : hole.strokeIndex;
}

/** Peek stays at or under 40% of the viewport so the bottom row stays on screen. */
export function drawerStops(screenHeight: number, peekHeight = 176): { peek: number; half: number; full: number } {
  const full = Math.max(240, Math.round(screenHeight));
  const peekCap = Math.floor(screenHeight * 0.4);
  const peek = Math.min(Math.max(120, Math.round(peekHeight)), peekCap, full);
  const half = Math.min(full, Math.max(peek + 48, Math.round(full * 0.5)));
  return { peek, half, full };
}

export function snapDrawer(height: number, stops: { peek: number; half: number; full: number }): DrawerStop {
  const order: DrawerStop[] = ['peek', 'half', 'full'];
  let best: DrawerStop = 'peek';
  let gap = Number.POSITIVE_INFINITY;
  for (const stop of order) {
    const next = Math.abs(stops[stop] - height);
    if (next < gap) {
      gap = next;
      best = stop;
    }
  }
  return best;
}

/** 0 points up the screen, toward the green. Positive is clockwise, the way the wind is blowing. */
export function windArrowDegrees(input: { windFromDeg: number; bearingDeg: number }): number {
  const blowingToward = (input.windFromDeg + 180) % 360;
  let delta = blowingToward - input.bearingDeg;
  while (delta > 180) delta -= 360;
  while (delta < -180) delta += 360;
  return Math.round(delta);
}

export function moveDrawer(current: DrawerStop, action: 'expand' | 'collapse'): DrawerStop {
  const index = DRAWER_STOPS.indexOf(current);
  if (index < 0) return 'peek';
  if (action === 'expand') return DRAWER_STOPS[Math.min(DRAWER_STOPS.length - 1, index + 1)] ?? 'full';
  return DRAWER_STOPS[Math.max(0, index - 1)] ?? 'peek';
}

export interface WindOnHole {
  headwindMph: number | null;
  /** Short line for the weather chip. The speed is the measured wind, not a new number. */
  phrase: string;
}

/**
 * Wind from WeatherKit is meteorological (the direction it comes from).
 * Positive headwind is into the player along the hole.
 * A positive crosswind comes from the left (left to right as you look down the hole).
 */
export function windOnHole(input: { windFromDeg: number; windMph: number; bearingDeg: number }): WindOnHole {
  const head = headwindMph({ windFromDeg: input.windFromDeg, windMph: input.windMph, shotBearingDeg: input.bearingDeg });
  if (head == null || !Number.isFinite(input.windMph)) return { headwindMph: null, phrase: 'Wind unavailable' };
  const delta = ((input.bearingDeg - input.windFromDeg) * Math.PI) / 180;
  const cross = input.windMph * Math.sin(delta);
  const speed = Math.round(input.windMph);
  let way = 'light';
  if (Math.abs(head) >= Math.abs(cross) && head > 0.5) way = 'into';
  else if (Math.abs(head) >= Math.abs(cross) && head < -0.5) way = 'helping';
  else if (cross > 0.5) way = 'left to right';
  else if (cross < -0.5) way = 'right to left';
  return { headwindMph: head, phrase: `${speed} mph ${way}` };
}

export interface EstimatedPlaysLike {
  /** Null until wind, elevation, and temperature are all known. */
  yards: number | null;
  missing: string[];
  label: 'Estimated';
}

/**
 * Into the wind: 1% of the card yardage per mph of the headwind component.
 * Helping wind: half of that, about 0.5% per mph. A crosswind is the component, not the full speed.
 * A card hole can be longer than one shot, so this does not use the 500-yard single-shot guard.
 * The result is a model, not a measurement.
 */
export function estimatedPlaysLike(input: {
  rawYards: number;
  headwindMph: number | null;
  elevationFeet: number | null;
  temperatureF: number | null;
}): EstimatedPlaysLike {
  const label = 'Estimated' as const;
  if (!Number.isFinite(input.rawYards) || input.rawYards <= 0 || input.rawYards > 700) {
    return { yards: null, missing: ['distance'], label };
  }
  const missing: string[] = [];
  let wind = 0;
  let elevation = 0;
  let temperature = 0;
  if (input.headwindMph == null || !Number.isFinite(input.headwindMph)) missing.push('wind');
  else {
    const capped = Math.max(-80, Math.min(80, input.headwindMph));
    const fraction = capped >= 0 ? PLAYS_LIKE_RULES.windFractionPerMph : PLAYS_LIKE_RULES.windFractionPerMph / 2;
    let yards = input.rawYards * fraction * capped;
    const cap = input.rawYards * PLAYS_LIKE_RULES.maxWindFraction;
    if (Math.abs(yards) > cap) yards = Math.sign(yards) * cap;
    wind = yards;
  }
  if (input.elevationFeet == null || !Number.isFinite(input.elevationFeet)) missing.push('elevation');
  else {
    const feet = Math.max(-400, Math.min(400, input.elevationFeet));
    elevation = feet * PLAYS_LIKE_RULES.yardsPerFoot;
  }
  if (input.temperatureF == null || !Number.isFinite(input.temperatureF)) missing.push('temperature');
  else {
    const temp = Math.max(-20, Math.min(130, input.temperatureF));
    temperature =
      ((temp - PLAYS_LIKE_RULES.temperatureReferenceF) / 10) *
      PLAYS_LIKE_RULES.yardsPer10FAt250 *
      (input.rawYards / PLAYS_LIKE_RULES.referenceDistance);
  }
  if (missing.length > 0) return { yards: null, missing, label };
  return { yards: Math.round((input.rawYards + wind + elevation + temperature) * 10) / 10, missing, label };
}

export function hazardLine(hazard: AuburnHazard, tee: AuburnTee): string {
  const span = hazard.byTee[tee];
  const place = `${hazard.kind}${hazard.greenside ? ' greenside' : ''} ${hazard.side}`.trim();
  if (!span || !Number.isFinite(span.reach) || !Number.isFinite(span.carry)) return place;
  if (span.carry <= 0) return `${place}, behind this tee`;
  const reach = Math.max(0, Math.round(span.reach));
  const carry = Math.round(span.carry);
  return `${place} ${reach}–${carry}`;
}

export function notesFor(hole: AuburnHole, fields: readonly string[]): AuburnNote[] {
  return hole.notes.filter((note) => fields.includes(note.field));
}

/** First tap records par. Later taps add a stroke, capped so a slip cannot run away. */
export function applyScore(current: number | null, par: number): number {
  if (current == null) return par;
  return Math.min(15, current + 1);
}

export function lowerScore(current: number | null, par: number): number {
  if (current == null) return Math.max(1, par - 1);
  return Math.max(1, current - 1);
}
