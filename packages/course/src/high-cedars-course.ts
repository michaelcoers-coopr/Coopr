import { bearingDegrees, distanceYards, greenYardsFrom, holeOverlay, METERS_PER_YARD } from '@coopr/engine';
import type { LatLon, MapFeature } from '@coopr/domain';
import type { LineHole } from './lines';
import { loadHighCedarsPilot } from './high-cedars';

/**
 * Cedars at High Cedars, Orting, WA. The 18 is the championship course.
 * Yardages, par, and both handicap rows are the club's 2019 scorecard
 * (https://highcedars.com/scorecard/, image HC-Scorecard-inside-RESET).
 * Ratings on that card are the ones stored here. OpenGolfAPI's ratings differ and are not used.
 * The printed Gold total is 5,579. The nine-plus-nine hole yardages sum to 5,577.
 * That two-yard gap is not assigned to a hole.
 * Geometry is OpenStreetMap. Front, back, and hazard reach are measured from it and labeled Estimated.
 * Tee color is not tagged on the map, so a tee yardage is not a surveyed coordinate.
 */

export const HIGH_CEDARS_TEE_KEYS = ['blue', 'white', 'gold', 'red'] as const;
export type HighCedarsTee = (typeof HIGH_CEDARS_TEE_KEYS)[number];

export interface HighCedarsTeeSet {
  key: HighCedarsTee;
  name: string;
  totalYards: number;
  /** Null when the card prints a dash for that tee and gender. */
  menRating: { course: number; slope: number } | null;
  womenRating: { course: number; slope: number } | null;
}

const CARD: { par: number; men: number; red: number; blue: number; white: number; gold: number; redYd: number }[] = [
  { par: 5, men: 7, red: 9, blue: 501, white: 484, gold: 416, redYd: 410 },
  { par: 3, men: 9, red: 11, blue: 204, white: 195, gold: 171, redYd: 163 },
  { par: 4, men: 15, red: 7, blue: 336, white: 299, gold: 292, redYd: 251 },
  { par: 4, men: 3, red: 5, blue: 429, white: 399, gold: 325, redYd: 318 },
  { par: 5, men: 5, red: 1, blue: 549, white: 524, gold: 431, redYd: 419 },
  { par: 4, men: 11, red: 13, blue: 360, white: 314, gold: 305, redYd: 301 },
  { par: 4, men: 13, red: 17, blue: 354, white: 333, gold: 288, redYd: 276 },
  { par: 3, men: 17, red: 15, blue: 178, white: 170, gold: 168, redYd: 163 },
  { par: 4, men: 1, red: 3, blue: 424, white: 405, gold: 380, redYd: 362 },
  { par: 5, men: 4, red: 2, blue: 525, white: 517, gold: 485, redYd: 475 },
  { par: 3, men: 16, red: 12, blue: 190, white: 168, gold: 152, redYd: 148 },
  { par: 4, men: 8, red: 6, blue: 386, white: 373, gold: 346, redYd: 335 },
  { par: 3, men: 18, red: 18, blue: 171, white: 148, gold: 132, redYd: 126 },
  { par: 4, men: 12, red: 16, blue: 360, white: 336, gold: 330, redYd: 251 },
  { par: 4, men: 14, red: 14, blue: 340, white: 306, gold: 297, redYd: 271 },
  { par: 4, men: 2, red: 10, blue: 415, white: 405, gold: 315, redYd: 303 },
  { par: 4, men: 10, red: 8, blue: 386, white: 370, gold: 311, redYd: 300 },
  { par: 5, men: 6, red: 4, blue: 539, white: 514, gold: 433, redYd: 423 },
];

export const HIGH_CEDARS_GOLD_PRINTED_TOTAL = 5579;

export interface HighCedarsHazard {
  kind: string;
  side: 'left' | 'right';
  greenside: boolean;
  offLineYd: number;
  byTee: Partial<Record<HighCedarsTee, { reach: number; carry: number }>>;
}

export interface HighCedarsHole extends LineHole<HighCedarsTee> {
  hole: number;
  par: number;
  strokeIndex: number;
  strokeIndexRed: number;
  yards: Record<HighCedarsTee, number>;
  bearingDeg: number | null;
  /** Null when the extract has no elevation for this hole. */
  elevationFt: null;
  lineYd: number;
  lineMissing: boolean;
  greenMissing: boolean;
  fairwayMapped: boolean;
  frontFromLineEndYd: number | null;
  backFromLineEndYd: number | null;
  hazards: HighCedarsHazard[];
  /** What this hole does not have from a checked source. */
  unverified: string[];
}

export interface HighCedarsPlan {
  fairways: MapFeature[];
  obstacles: MapFeature[];
  line: [number, number][];
  green: [number, number][];
}

function lengthYards(line: readonly LatLon[]): number {
  let total = 0;
  for (let index = 1; index < line.length; index += 1) {
    total += distanceYards(line[index - 1]!, line[index]!);
  }
  return total;
}

function project(line: readonly LatLon[], point: LatLon): { along: number; off: number; left: boolean } | null {
  if (line.length < 2) return null;
  const origin = line[0]!;
  const toMeters = (item: LatLon) => {
    const lat = (origin.lat * Math.PI) / 180;
    const east = ((item.lon - origin.lon) * Math.PI / 180) * Math.cos(lat) * 6_371_000;
    const north = ((item.lat - origin.lat) * Math.PI / 180) * 6_371_000;
    return { east, north };
  };
  const points = line.map(toMeters);
  const target = toMeters(point);
  let best: { dist2: number; along: number; off: number; left: boolean } | null = null;
  let walked = 0;
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1]!;
    const end = points[index]!;
    const dx = end.east - start.east;
    const dy = end.north - start.north;
    const span2 = dx * dx + dy * dy;
    const span = Math.sqrt(span2);
    const raw = span2 === 0 ? 0 : ((target.east - start.east) * dx + (target.north - start.north) * dy) / span2;
    const t = Math.max(0, Math.min(1, raw));
    const closeEast = start.east + dx * t;
    const closeNorth = start.north + dy * t;
    const offEast = target.east - closeEast;
    const offNorth = target.north - closeNorth;
    const dist2 = offEast * offEast + offNorth * offNorth;
    if (!best || dist2 < best.dist2) {
      const cross = dx * offNorth - dy * offEast;
      best = { dist2, along: walked + span * t, off: Math.sqrt(dist2), left: cross >= 0 };
    }
    walked += span;
  }
  if (!best) return null;
  return { along: best.along / METERS_PER_YARD, off: best.off / METERS_PER_YARD, left: best.left };
}

function hazardFrom(feature: MapFeature, line: readonly LatLon[], green: MapFeature | null, yards: Record<HighCedarsTee, number>, lineYd: number): HighCedarsHazard | null {
  const samples = feature.rings.flatMap((ring) => ring);
  const hits = samples.flatMap((point) => {
    const placed = project(line, point);
    return placed ? [placed] : [];
  });
  if (hits.length === 0) return null;
  const along = hits.map((hit) => hit.along);
  const reach = Math.min(...along);
  const carry = Math.max(...along);
  const closest = hits.reduce((best, hit) => (hit.off < best.off ? hit : best));
  const byTee: HighCedarsHazard['byTee'] = {};
  for (const tee of HIGH_CEDARS_TEE_KEYS) {
    const shift = yards[tee] - lineYd;
    const teeReach = reach + shift;
    const teeCarry = carry + shift;
    if (teeReach > 0 && teeCarry > 0) byTee[tee] = { reach: Math.round(teeReach), carry: Math.round(teeCarry) };
  }
  if (Object.keys(byTee).length === 0) return null;
  const greenside = green != null && feature.rings.some((ring) => ring.some((point) => green.rings.some((edge) => edge.length >= 3 && pointInside(edge, point))));
  return {
    kind: feature.kind === 'hazard' ? 'water' : 'bunker',
    side: closest.left ? 'left' : 'right',
    greenside,
    offLineYd: Math.round(closest.off),
    byTee,
  };
}

function pointInside(ring: readonly LatLon[], point: LatLon): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const yi = ring[i]!.lat;
    const xi = ring[i]!.lon;
    const yj = ring[j]!.lat;
    const xj = ring[j]!.lon;
    const hit = yi > point.lat !== yj > point.lat && point.lon < ((xj - xi) * (point.lat - yi)) / ((yj - yi) || 1e-15) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}

function buildHoles(): { holes: HighCedarsHole[]; plans: Record<number, HighCedarsPlan> } {
  const pilot = loadHighCedarsPilot();
  const scorecard = CARD.map((row, index) => ({
    holeNumber: index + 1,
    par: row.par,
    strokeIndex: row.men,
    yardagesByTee: { blue: row.blue, white: row.white, gold: row.gold, red: row.redYd },
  }));
  const plans: Record<number, HighCedarsPlan> = {};
  const holes = CARD.map((row, index) => {
    const hole = index + 1;
    const yards = { blue: row.blue, white: row.white, gold: row.gold, red: row.redYd };
    const overlay = holeOverlay(pilot.features, scorecard, hole);
    const line = overlay.line;
    const unverified: string[] = [];
    const lineMissing = line.length < 2;
    if (lineMissing) unverified.push('No championship hole line in OpenStreetMap.');
    const lineYd = lineMissing ? 0 : Math.round(lengthYards(line));
    const green = overlay.green;
    const greenMissing = green == null;
    if (greenMissing) unverified.push('No single green contains the end of the hole line.');
    const greenRing = green?.rings[0] ?? null;
    const measured = !lineMissing && greenRing ? greenYardsFrom(line[0]!, greenRing) : null;
    if (!measured && !greenMissing) unverified.push('The green polygon could not be measured from the hole start.');
    const frontFromLineEndYd = measured ? Math.round(measured.frontYards - lineYd) : null;
    const backFromLineEndYd = measured ? Math.round(measured.backYards - lineYd) : null;
    const fairwayMapped = overlay.fairways.length > 0;
    if (!fairwayMapped) unverified.push('No fairway polygon meets the hole line.');
    const onThisHole = lineMissing
      ? []
      : pilot.features.filter((feature) => {
          if (feature.kind !== 'bunker' && feature.kind !== 'hazard') return false;
          if (overlay.bunkers.includes(feature) || overlay.hazards.includes(feature)) return true;
          return feature.rings.some((ring) =>
            ring.some((point) => overlay.fairways.some((fairway) => fairway.rings.some((edge) => edge.length >= 3 && pointInside(edge, point)))),
          );
        });
    const hazards = onThisHole.flatMap((feature) => {
      const built = hazardFrom(feature, line, green, yards, lineYd);
      return built ? [built] : [];
    });
    if (hazards.length === 0) unverified.push('No bunker or water polygon meets the hole line.');
    unverified.push('Tee color is not on the map. Front, back, and hazard distances are Estimated.');
    const end = line[line.length - 1];
    const bearingDeg = !lineMissing && end ? bearingDegrees(line[0]!, end) : null;
    plans[hole] = {
      fairways: [...overlay.fairways], obstacles: pilot.features.filter(feature =>
        (feature.kind === 'bunker' || feature.kind === 'hazard') &&
        (onThisHole.includes(feature) || feature.rings.some(ring => ring.some(point =>
          (project(line, point)?.off ?? Infinity) <= 40)))),

      line: line.map((point) => [point.lat, point.lon]),
      green: (greenRing ?? []).map((point) => [point.lat, point.lon]),
    };
    return {
      hole,
      par: row.par,
      strokeIndex: row.men,
      strokeIndexRed: row.red,
      yards,
      bearingDeg,
      elevationFt: null,
      lineYd,
      lineMissing,
      greenMissing,
      fairwayMapped,
      frontFromLineEndYd,
      backFromLineEndYd,
      hazards,
      unverified,
    };
  });
  return { holes, plans };
}

const built = buildHoles();

export const highCedarsHoles = built.holes;
export const highCedarsPlans = built.plans;

export const highCedarsTees: HighCedarsTeeSet[] = [
  { key: 'blue', name: 'Blue', totalYards: 6647, menRating: { course: 71.5, slope: 120 }, womenRating: null },
  { key: 'white', name: 'White', totalYards: 6260, menRating: { course: 70.1, slope: 115 }, womenRating: { course: 75.5, slope: 127 } },
  { key: 'gold', name: 'Gold', totalYards: 5577, menRating: { course: 66.3, slope: 110 }, womenRating: { course: 71.5, slope: 118 } },
  { key: 'red', name: 'Red', totalYards: 5295, menRating: { course: 64.8, slope: 107 }, womenRating: { course: 70.5, slope: 115 } },
];

export const highCedarsCourse = {
  id: 'high-cedars',
  name: 'High Cedars Golf Club',
  locality: 'Orting',
  region: 'WA',
  par: 72,
  latitude: 47.112254,
  longitude: -122.238951,
  tees: highCedarsTees,
  holes: highCedarsHoles,
  cardSource: 'https://highcedars.com/scorecard/ (HC-Scorecard-inside-RESET, 2019)',
  geometrySource: '© OpenStreetMap contributors, ODbL',
};

export function highCedarsPlan(holeNumber: number): HighCedarsPlan | null {
  const plan = highCedarsPlans[holeNumber];
  if (!plan || plan.line.length < 2) return null;
  return plan;
}

export function highCedarsStrokeIndex(hole: HighCedarsHole, tee: HighCedarsTee): number {
  return tee === 'red' ? hole.strokeIndexRed : hole.strokeIndex;
}
