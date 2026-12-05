import { readDevice, updateDevice } from './device-store';

export interface CourseOpenRound {
  hole: number;
  strokes: Array<number | null>;
}

export function readCourseOpen(courseId: string): CourseOpenRound | null {
  return readDevice().courseOpen?.[courseId] ?? null;
}

export function saveCourseOpen(courseId: string, round: CourseOpenRound): void {
  updateDevice((snap) => ({ ...snap, courseOpen: { ...(snap.courseOpen ?? {}), [courseId]: round } }));
}

export function listCourseOpens(): { id: string; hole: number }[] {
  return Object.entries(readDevice().courseOpen ?? {}).map(([id, round]) => ({ id, hole: round.hole }));
}

export function clearCourseOpen(courseId: string): void {
  updateDevice((snap) => {
    if (!snap.courseOpen?.[courseId]) return snap;
    const courseOpen = { ...snap.courseOpen };
    delete courseOpen[courseId];
    return { ...snap, courseOpen };
  });
}
