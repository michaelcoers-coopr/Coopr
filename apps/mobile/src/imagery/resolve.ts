import { COURSE_REGISTRY } from '../courses/generated/registry';

export type ImageryView = 'cinematic' | 'tactical';

/**
 * One hole picture. The requested view is the view that is returned.
 * A missing plate is unavailable. It is never filled with the other view.
 */
export interface HoleImagery {
  courseId: string;
  hole: number;
  requested: ImageryView;
  kind: ImageryView;
  available: boolean;
  metric: boolean;
  registration: 'validated' | 'none';
  source: string;
  attribution: string;
  date: string;
  /** Shot lines are drawn only when the package evidence turns geographic overlays on. */
  allowOverlays: boolean;
}

const MISSING = {
  available: false,
  metric: false,
  registration: 'none' as const,
  source: '',
  date: '',
  allowOverlays: false,
};

export function resolveHoleImagery(courseId: string, hole: number, requested: ImageryView): HoleImagery {
  const safeHole = Math.min(18, Math.max(1, Math.round(hole) || 1));
  const course = COURSE_REGISTRY.find((item) => item.id === courseId || item.aliases.includes(courseId));
  const plate = course?.holes.find((item) => item.hole === safeHole)?.images[requested];
  if (!course || !plate) {
    return {
      courseId: course?.id ?? courseId,
      hole: safeHole,
      requested,
      kind: requested,
      attribution: course?.attribution ?? '',
      ...MISSING,
    };
  }
  return {
    courseId: course.id,
    hole: safeHole,
    requested,
    kind: requested,
    available: true,
    metric: plate.metric,
    registration: plate.registration,
    source: plate.source,
    attribution: plate.attribution,
    date: plate.date ?? '',
    allowOverlays: plate.allowOverlays,
  };
}
