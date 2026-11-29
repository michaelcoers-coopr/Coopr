import type { LatLon } from '@coopr/domain';
import { distanceYards, greenYardsFrom, holeOverlay, ringCentroid } from '@coopr/engine';
import { MAX_TO_GREEN_YARDS, loadPlayCourse } from '../courses/pick';

export interface GlanceGreen {
  front: number;
  center: number;
  back: number;
  estimated: true;
}

/**
 * Front, center, and back from the OSM green while the phone is on this hole.
 * Blank when there is no fix, the phone is far from this green, or another hole's green is closer.
 */
export function glanceGreenYards(courseKey: string, hole: number, here: LatLon | null): GlanceGreen | null {
  if (!here || !Number.isFinite(here.lat) || !Number.isFinite(here.lon)) return null;
  if (!Number.isInteger(hole) || hole < 1 || hole > 18) return null;
  const pilot = loadPlayCourse(courseKey);
  const ring = holeOverlay(pilot.features, pilot.record.scorecard, hole).green?.rings[0];
  if (!ring || ring.length < 3) return null;
  const center = ringCentroid(ring);
  if (!center) return null;
  const hereYards = distanceYards(here, center);
  if (hereYards > MAX_TO_GREEN_YARDS) return null;
  for (let other = 1; other <= 18; other += 1) {
    if (other === hole) continue;
    const otherRing = holeOverlay(pilot.features, pilot.record.scorecard, other).green?.rings[0];
    if (!otherRing) continue;
    const otherCenter = ringCentroid(otherRing);
    if (!otherCenter) continue;
    if (distanceYards(here, otherCenter) + 15 < hereYards) return null;
  }
  const yards = greenYardsFrom(here, ring);
  if (!yards) return null;
  return {
    front: Math.round(yards.frontYards),
    center: Math.round(yards.centerYards),
    back: Math.round(yards.backYards),
    estimated: true,
  };
}
