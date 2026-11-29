import type { LatLon } from '@coopr/domain';
import { closestPointOnSegment, distanceYards, greenYardsFrom, holeOverlay } from '@coopr/engine';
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
