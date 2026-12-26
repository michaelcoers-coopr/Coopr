import { stricterAdvicePolicy, type RoundAdvicePolicy } from '@coopr/engine';
import { readDevice, updateDevice } from './device-store';

export interface CourseOpenRound {
  advicePolicy?: RoundAdvicePolicy;
  hole: number;
  strokes: Array<number | null>;
}

export function readCourseOpen(courseId: string): CourseOpenRound | null {
  return readDevice().courseOpen?.[courseId] ?? null;
}

export function saveCourseOpen(courseId: string, round: CourseOpenRound): void {
  updateDevice((snap) => {
    const advicePolicy = stricterAdvicePolicy(snap.courseOpen?.[courseId]?.advicePolicy, round.advicePolicy);
    return { ...snap, courseOpen: { ...(snap.courseOpen ?? {}), [courseId]: { ...round, ...(advicePolicy ? { advicePolicy } : {}) } } };
  });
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
