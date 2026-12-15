import type { CourseKey, XY } from '@coopr/course';

// Registration uses the same yard plane and exact polygon revision as shotMap.
// Height is in millimeters. Grid rows follow increasing screen Y, toward the tee.
export interface GreenSurvey {
  course: CourseKey;
  hole: number;
  source: 'putting-survey';
  rightsReceipt: string;
  registrationReview: string;
  outline: XY[];
  origin: XY;
  stepYards: number;
  heightMm: (number | null)[][];
}

// Only reviewed putting surveys belong here. Course terrain and imagery cannot qualify.
export const approvedGreens: readonly GreenSurvey[] = [];

function inside(p: XY, ring: XY[]) {
  let inRing = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!,
      b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inRing = !inRing;
  }
  return inRing;
}

export function slopeSamples(survey: GreenSurvey, course: CourseKey, hole: number, green: XY[]) {
  const result: { location: XY; downhill: XY; percent: number }[] = [];
  const { heightMm: grid, stepYards: step, origin } = survey;
  if (
    survey.course !== course ||
    survey.hole !== hole ||
    survey.source !== 'putting-survey' ||
    !survey.rightsReceipt.trim() ||
    !survey.registrationReview.trim() ||
    green.length < 3 ||
    survey.outline.length !== green.length ||
    green.some(
      (p, i) => !Number.isFinite(p.x + p.y) || p.x !== survey.outline[i]?.x || p.y !== survey.outline[i]?.y,
    ) ||
    !Number.isFinite(step) ||
    step <= 0 ||
    !Number.isFinite(origin.x + origin.y) ||
    grid.length < 3 ||
    grid.length > 512 ||
    grid.some((row) => row.length !== grid[0]!.length || row.length > 512)
  )
    return result;
  for (let y = 1; y < grid.length - 1; y++) {
    const row = grid[y]!;
    for (let x = 1; x < row.length - 1; x++) {
      const west = row[x - 1],
        east = row[x + 1],
        north = grid[y - 1]![x],
        south = grid[y + 1]![x];
      if (![west, east, north, south, row[x]].every(Number.isFinite)) continue;
      const location = { x: origin.x + x * step, y: origin.y + y * step };
      if (
        ![
          [0, 0],
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].every(([dx, dy]) => inside({ x: location.x + dx! * step, y: location.y + dy! * step }, green))
      )
        continue;
      const dx = west! - east!,
        dy = north! - south!;
      const magnitude = Math.hypot(dx, dy);
      if (!Number.isFinite(magnitude) || !magnitude) continue;
      const percent = (100 * magnitude) / (2 * step * 914.4);
      if (!Number.isFinite(percent)) continue;
      result.push({ location, downhill: { x: dx / magnitude, y: dy / magnitude }, percent });
    }
  }
  return result;
}
