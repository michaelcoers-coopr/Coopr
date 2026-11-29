import { distanceYards, holeOverlay } from '@coopr/engine';
import type { LatLon } from '@coopr/domain';
import { loadAuburnPilot } from '@coopr/course';
import { loadHighCedarsPilot } from '@coopr/course';
import type { HoleQuality, MapFeature, OpenCourseRecord } from '@coopr/domain';

/** Two miles. A green farther than this is not shown as the hole you are standing on. */
export const FAR_COURSE_YARDS = 2 * 1760;
/** A to-green number above this is the wrong hole or the wrong course. */
export const MAX_TO_GREEN_YARDS = 700;
/** A non-1 start only counts this close to that tee. */
export const START_TEE_YARDS = 30;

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
    return { key: nearest.key, ask: false, nearestKey: nearest.key, yards: nearest.yards };
  }
  if (selected.yards > FAR_COURSE_YARDS) {
    const nearEnough = nearest.yards <= FAR_COURSE_YARDS;
    return { key: nearEnough ? nearest.key : selected.key, ask: nearEnough, nearestKey: nearest.key, yards: selected.yards };
  }
  return { key: selected.key, ask: false, nearestKey: nearest.key, yards: selected.yards };
}

/**
 * Home preview. More than two miles from every course is off the course:
 * keep the last course name, with no hole, or say to pick one.
 */
export function homePreview(input: { here: LatLon | null; selectedKey: string | null }): { key: string | null; offCourse: boolean; pill: string } {
  const keys = playCourseKeys();
  const selected = input.selectedKey && keys.includes(input.selectedKey) ? input.selectedKey : null;
  const nameOf = (key: string) => {
    const raw = loadPlayCourse(key).record.name;
    return (/high cedars/i.test(raw) ? 'High Cedars Golf Club' : raw).toUpperCase();
  };
  if (!input.here) {
    const key = selected ?? 'high-cedars-orting';
    return { key, offCourse: false, pill: '' };
  }
  const nearest = keys
    .map((key) => {
      const pilot = loadPlayCourse(key);
      if (pilot.record.latitude == null || pilot.record.longitude == null) return null;
      return distanceYards(input.here!, { lat: pilot.record.latitude, lon: pilot.record.longitude });
    })
    .filter((yards): yards is number => yards != null)
    .sort((a, b) => a - b)[0];
  if (nearest != null && nearest > FAR_COURSE_YARDS) {
    if (!selected) return { key: null, offCourse: true, pill: 'PICK A COURSE' };
    return { key: selected, offCourse: true, pill: nameOf(selected) };
  }
  const choice = chooseCourse({ here: input.here, selectedKey: selected, eventKey: null });
  return { key: choice.key, offCourse: false, pill: '' };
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

export function teeYards(pilot: PlayPilot, here: LatLon): { hole: number; yards: number }[] {
  const rows: { hole: number; yards: number }[] = [];
  for (let hole = 1; hole <= 18; hole += 1) {
    const tee = holeOverlay(pilot.features, pilot.record.scorecard, hole).line[0];
    if (!tee) continue;
    rows.push({ hole, yards: distanceYards(here, tee) });
  }
  return rows;
}

/**
 * Hole 1 unless the golfer is within 30 yards of another tee and clearly closer to it than to hole 1.
 */
export function startHoleChoice(pilot: PlayPilot, here: LatLon | null): number {
  if (!here) return 1;
  const rows = teeYards(pilot, here);
  const first = rows.find((row) => row.hole === 1);
  const other = rows.filter((row) => row.hole !== 1).sort((a, b) => a.yards - b.yards)[0];
  if (!other || other.yards > START_TEE_YARDS) return 1;
  if (first && other.yards >= first.yards) return 1;
  return other.hole;
}

/**
 * Offer a switch when GPS is on another hole's tee, within 30 yards, and that hole has no score.
 * The current hole does not have to be scored first.
 */
export function teeSwitchOffer(
  pilot: PlayPilot,
  here: LatLon | null,
  currentHole: number,
  _currentScored = false,
  _atRoundStart = false,
  scores?: readonly (number | null)[] | null,
): number | null {
  if (!here) return null;
  const rows = teeYards(pilot, here);
  const hereNow = rows.find((row) => row.hole === currentHole);
  const nearest = rows.slice().sort((a, b) => a.yards - b.yards)[0];
  if (!nearest || nearest.hole === currentHole || nearest.yards > START_TEE_YARDS) return null;
  if (hereNow && nearest.yards >= hereNow.yards) return null;
  if (scores?.[nearest.hole - 1] != null) return null;
  return nearest.hole;
}

export function roundCourse(key: string | null | undefined): { courseName: string; card: { holeNumber: number; par: number | null; strokeIndex: number | null; yards: number | null }[] } {
  const pilot = loadPlayCourse(key);
  const courseName = /high cedars/i.test(pilot.record.name) ? 'High Cedars Golf Club' : pilot.record.name;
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
