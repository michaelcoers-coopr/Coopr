import type { LatLon, MapFeature } from '@coopr/domain';
import {
  associateHoleGeometry,
  closestPointOnSegment,
  distanceToRingYards,
  distanceYards,
  greenYardsFrom,
  holeOverlay,
  METERS_PER_YARD,
  pointInOrOnRing,
  TEE_MATCH_METERS,
} from '@coopr/engine';
import { loadPlayCourse } from '../courses/pick';

export interface GlanceGreen {
  front: number;
  center: number;
  back: number;
  estimated: true;
}

/** How far the phone can sit from the tee-to-green line and still be on that hole. */
export const ON_HOLE_CORRIDOR_YARDS = 120;

export function pointAlongLine(line: readonly LatLon[], fraction: number): LatLon | null {
  if (line.length === 0) return null;
  if (line.length === 1 || fraction <= 0) return line[0] ?? null;
  if (fraction >= 1) return line[line.length - 1] ?? null;
  const lengths: number[] = [];
  let total = 0;
  for (let index = 0; index < line.length - 1; index += 1) {
    const step = distanceYards(line[index]!, line[index + 1]!);
    lengths.push(step);
    total += step;
  }
  if (total <= 0) return line[0] ?? null;
  let remain = total * fraction;
  for (let index = 0; index < lengths.length; index += 1) {
    const step = lengths[index] ?? 0;
    const start = line[index];
    const end = line[index + 1];
    if (!start || !end) return null;
    if (remain <= step) {
      const t = step === 0 ? 0 : remain / step;
      return { lat: start.lat + (end.lat - start.lat) * t, lon: start.lon + (end.lon - start.lon) * t };
    }
    remain -= step;
  }
  return line[line.length - 1] ?? null;
}

function distanceToLine(here: LatLon, line: readonly LatLon[]): number | null {
  if (line.length === 0) return null;
  let best = distanceYards(here, line[0]!);
  for (let index = 0; index < line.length - 1; index += 1) {
    const on = closestPointOnSegment(here, line[index]!, line[index + 1]!);
    best = Math.min(best, distanceYards(here, on));
  }
  return best;
}

function featureNearStart(feature: MapFeature, start: LatLon): boolean {
  if (feature.rings.some((ring) => ring.length >= 3 && pointInOrOnRing(start, ring))) return true;
  return feature.rings.some((ring) => {
    const yards = distanceToRingYards(start, ring);
    return yards != null && yards * METERS_PER_YARD <= TEE_MATCH_METERS;
  });
}

function insideFeature(feature: MapFeature | null | undefined, here: LatLon): boolean {
  return !!feature && feature.rings.some((ring) => ring.length >= 3 && pointInOrOnRing(here, ring));
}

const holeShapeCache = new Map<string, { tees: MapFeature[]; green: MapFeature | null; polygons: MapFeature[] }>();

function holeShapes(courseKey: string, hole: number): { tees: MapFeature[]; green: MapFeature | null; polygons: MapFeature[] } {
  const key = `${courseKey}:${hole}`;
  const cached = holeShapeCache.get(key);
  if (cached) return cached;
  const pilot = loadPlayCourse(courseKey);
  const geometry = associateHoleGeometry(pilot.features, pilot.record.scorecard).find((item) => item.holeNumber === hole);
  const start = geometry?.line[0];
  const tees = start
    ? pilot.features.filter((feature) => feature.kind === 'tee' && featureNearStart(feature, start))
    : [];
  const overlay = holeOverlay(pilot.features, pilot.record.scorecard, hole);
  const green = geometry?.green ?? null;
  const shapes = {
    tees,
    green,
    polygons: [...tees, ...(green ? [green] : []), ...overlay.fairways, ...overlay.bunkers, ...overlay.hazards],
  };
  holeShapeCache.set(key, shapes);
  return shapes;
}

function insideCurrentHolePolygons(courseKey: string, hole: number, here: LatLon): boolean {
  return holeShapes(courseKey, hole).polygons.some((feature) => insideFeature(feature, here));
}

function insideOtherHoleTeeOrGreen(courseKey: string, hole: number, here: LatLon): boolean {
  for (let other = 1; other <= 18; other += 1) {
    if (other === hole) continue;
    const { tees, green } = holeShapes(courseKey, other);
    if (tees.some((tee) => insideFeature(tee, here)) || insideFeature(green, here)) return true;
  }
  return false;
}

/** Play-only GPS decision shared by the native map and the green readout. */
export const OFF_HOLE_GPS_COPY = 'GPS off this hole. Card yardage.';

/**
 * Keep live GPS beside another hole's tee or green when this green is still the short shot.
 * 80 yards is the center distance. Every named miss in the recheck is inside it, and the
 * farthest rejected neighbor tee or green that still passes the corridor is 79.7 yards
 * from the green ring. The next neighbor spots sit at 80.5 and 81 yards, so 80 keeps the
 * short shot without treating a tee well away from this green as this hole.
 */
export const OWN_GREEN_KEEP_GPS_YARDS = 80;
/** Hold live GPS through 5 yards of movement after it has already been accepted near the green. */
export const OWN_GREEN_GPS_HOLD_YARDS = 5;

let gpsHold: { courseKey: string; hole: number; kept: boolean } | null = null;

export function playHoleGps(courseKey: string, hole: number, here: LatLon | null): { green: GlanceGreen | null; offHole: boolean } {
  if (!here || !Number.isFinite(here.lat) || !Number.isFinite(here.lon)) {
    gpsHold = null;
    return { green: null, offHole: false };
  }
  const green = glanceGreenYards(courseKey, hole, here);
  const holding = gpsHold?.courseKey === courseKey && gpsHold.hole === hole && gpsHold.kept;
  const nearGreen = green != null && green.center <= OWN_GREEN_KEEP_GPS_YARDS + (holding ? OWN_GREEN_GPS_HOLD_YARDS : 0);
  const besideOtherHole = insideOtherHoleTeeOrGreen(courseKey, hole, here) && !insideCurrentHolePolygons(courseKey, hole, here);
  const decision = green && (nearGreen || !besideOtherHole)
    ? { green, offHole: false }
    : { green: null, offHole: true };
  gpsHold = { courseKey, hole, kept: decision.green != null };
  return decision;
}

/**
 * Front, center, and back of the team's current hole.
 * The phone is on that hole when it is near the tee-to-green line. Another green being closer does not blank it.
 */
export function glanceGreenYards(courseKey: string, hole: number, here: LatLon | null): GlanceGreen | null {
  if (!here || !Number.isFinite(here.lat) || !Number.isFinite(here.lon)) return null;
  if (!Number.isInteger(hole) || hole < 1 || hole > 18) return null;
  const pilot = loadPlayCourse(courseKey);
  const overlay = holeOverlay(pilot.features, pilot.record.scorecard, hole);
  const ring = overlay.green?.rings[0];
  if (!ring || ring.length < 3 || overlay.line.length < 2) return null;
  const off = distanceToLine(here, overlay.line);
  if (off == null || off > ON_HOLE_CORRIDOR_YARDS) return null;
  const yards = greenYardsFrom(here, ring);
  if (!yards) return null;
  return {
    front: Math.round(yards.frontYards),
    center: Math.round(yards.centerYards),
    back: Math.round(yards.backYards),
    estimated: true,
  };
}

export function holeLine(courseKey: string, hole: number): readonly LatLon[] {
  const pilot = loadPlayCourse(courseKey);
  return holeOverlay(pilot.features, pilot.record.scorecard, hole).line;
}
