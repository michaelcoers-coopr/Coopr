import { distanceYards } from '@coopr/engine';
import { routeEnds, type CourseKey } from '@coopr/course';
import type { LatLon } from '@coopr/domain';

export function advanceDetector(course: CourseKey, hole: number) {
  const current = routeEnds(course, hole),
    next = routeEnds(course, hole + 1);
  let armed = false,
    first: number | null = null,
    last = 0;
  return (fix: LatLon | null, observed: number | null, scored: boolean) => {
    if (!current || !next || !fix || observed == null || !Number.isFinite(observed) || observed <= last) {
      first = null;
      return false;
    }
    if (observed - last > 30000) first = null;
    last = observed;
    const here = distanceYards(current.green, fix);
    if (here < 30) armed = true;
    if (!armed || !scored || here < 45 || distanceYards(next.tee, fix) > 30) {
      first = null;
      return false;
    }
    if (first == null) first = observed;
    if (observed - first < 4000) return false;
    armed = false;
    return true;
  };
}
