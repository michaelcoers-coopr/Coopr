import { distanceYards, holeOverlay } from '@coopr/engine';
import type { LatLon } from '@coopr/domain';
import { loadAuburnPilot } from '@coopr/course';
import { loadHighCedarsPilot } from '@coopr/course';
import type { HoleQuality, MapFeature, OpenCourseRecord } from '@coopr/domain';

/** Two miles. A green farther than this is not shown as the hole you are standing on. */
export const FAR_COURSE_YARDS = 2 * 1760;
/** A to-green number above this is the wrong hole or the wrong course. */
export const MAX_TO_GREEN_YARDS = 700;
/** Standing on a tee. Farther than this is not "this hole". */
export const TEE_STAND_YARDS = 120;

export interface PlayPilot {
  courseKey: string;
  record: OpenCourseRecord;
  features: readonly MapFeature[];
  quality: readonly HoleQuality[];
}

export interface CourseChoice {
  key: string;
  /** Ask before treating this course as the one under the golfer. */
  ask: boolean;
  nearestKey: string | null;
  yards: number | null;
}

const pilots: Record<string, () => PlayPilot> = {
  'high-cedars-orting': () => {
    const pilot = loadHighCedarsPilot();
    return { courseKey: pilot.courseKey, record: pilot.record, features: pilot.features, quality: pilot.quality };
  },
  'auburn-golf-course': () => {
    const pilot = loadAuburnPilot();
    return { courseKey: pilot.courseKey, record: pilot.record, features: pilot.features, quality: pilot.quality };
  },
};

export function loadPlayCourse(key: string | null | undefined): PlayPilot {
  const load = (key && pilots[key]) || pilots['high-cedars-orting']!;
  return load();
}

export function playCourseKeys(): string[] {
  return Object.keys(pilots);
}

export function courseKeyForName(name: string | null | undefined): string | null {
  const trimmed = name?.trim().toLowerCase() ?? '';
  if (!trimmed) return null;
  if (trimmed.includes('auburn')) return 'auburn-golf-course';
  if (trimmed.includes('high cedars') || trimmed.includes('cedars at high')) return 'high-cedars-orting';
  return null;
}

/**
 * Event rounds use the event course.
 * Otherwise the nearest course. A course whose center is more than two miles away is not used until the golfer says so.
 */
export function chooseCourse(input: {
  here: LatLon | null;
  selectedKey: string | null;
  eventKey: string | null;
}): CourseChoice {
  const keys = playCourseKeys();
  if (input.eventKey && keys.includes(input.eventKey)) {
    return { key: input.eventKey, ask: false, nearestKey: input.eventKey, yards: null };
  }
  const located = keys
    .map((key) => {
      const pilot = loadPlayCourse(key);
      const lat = pilot.record.latitude;
      const lon = pilot.record.longitude;
      if (lat == null || lon == null || !input.here) return { key, yards: null as number | null };
      return { key, yards: distanceYards(input.here, { lat, lon }) };
    })
    .filter((item): item is { key: string; yards: number } => item.yards != null)
    .sort((a, b) => a.yards - b.yards);
  const nearest = located[0] ?? null;
  if (!input.here || !nearest) {
    const key = input.selectedKey && keys.includes(input.selectedKey) ? input.selectedKey : keys[0]!;
    return { key, ask: false, nearestKey: nearest?.key ?? null, yards: null };
  }
  const selected = input.selectedKey ? located.find((item) => item.key === input.selectedKey) ?? null : null;
  if (!selected) {
    return { key: nearest.key, ask: nearest.yards > FAR_COURSE_YARDS, nearestKey: nearest.key, yards: nearest.yards };
  }
  if (selected.yards > FAR_COURSE_YARDS) {
    return { key: nearest.yards <= FAR_COURSE_YARDS ? nearest.key : selected.key, ask: true, nearestKey: nearest.key, yards: selected.yards };
  }
  return { key: selected.key, ask: false, nearestKey: nearest.key, yards: selected.yards };
}

/** Blank when the phone is off the course, or the green is too far to be this hole. */
export function toGreenYards(yards: number | null, courseYards: number | null): number | null {
  if (courseYards != null && courseYards > FAR_COURSE_YARDS) return null;
  if (yards == null || !Number.isFinite(yards) || yards <= 0) return null;
  if (yards > MAX_TO_GREEN_YARDS) return null;
  return yards;
}

export function courseYardsFrom(pilot: PlayPilot, here: LatLon | null): number | null {
  if (!here || pilot.record.latitude == null || pilot.record.longitude == null) return null;
  return distanceYards(here, { lat: pilot.record.latitude, lon: pilot.record.longitude });
}

/** The tee the golfer is standing on. Null when none is close. */
export function standingHole(pilot: PlayPilot, here: LatLon | null): { hole: number; yards: number } | null {
  if (!here) return null;
  let best: { hole: number; yards: number } | null = null;
  for (let hole = 1; hole <= 18; hole += 1) {
    const tee = holeOverlay(pilot.features, pilot.record.scorecard, hole).line[0];
    if (!tee) continue;
    const yards = distanceYards(here, tee);
    if (!best || yards < best.yards) best = { hole, yards };
  }
  if (!best || best.yards > TEE_STAND_YARDS) return null;
  return best;
}

export function roundCourse(key: string | null | undefined): { courseName: string; card: { holeNumber: number; par: number | null; strokeIndex: number | null; yards: number | null }[] } {
  const pilot = loadPlayCourse(key);
  const courseName = /high cedars/i.test(pilot.record.name) ? 'High Cedars' : pilot.record.name;
  return {
    courseName,
    card: pilot.record.scorecard.map((hole) => ({
      holeNumber: hole.holeNumber,
      par: hole.par,
      strokeIndex: hole.strokeIndex,
      yards: hole.yardagesByTee.white ?? null,
    })),
  };
}
