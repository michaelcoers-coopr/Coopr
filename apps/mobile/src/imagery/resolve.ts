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
  registration: 'validated' | 'framing-only' | 'unvalidated' | 'none';
  source: string;
  attribution: string;
  date: string;
  /** Shot lines are drawn only when the package evidence turns geographic overlays on. */
  allowOverlays: boolean;
  sha256: string;
  visuallyApproved: boolean;
  /** The existing High Cedars aerial plate. A replacement tactical file is false. */
  usesLegacyAerial: boolean;
}

const MISSING = {
  available: false,
  metric: false,
  registration: 'none' as const,
  source: '',
  date: '',
  allowOverlays: false,
  sha256: '',
  visuallyApproved: false,
  usesLegacyAerial: false,
};

/** Clamp to the course's own hole count. An unknown course is not forced to 18. */
export function clampHole(hole: number, holeCount: number): number {
  const count = Math.max(1, Math.round(holeCount) || 1);
  const rounded = Math.round(hole);
  const safe = Number.isFinite(rounded) && rounded > 0 ? rounded : 1;
  return Math.min(count, safe);
}

export function resolveHoleImagery(courseId: string, hole: number, requested: ImageryView): HoleImagery {
  const course = COURSE_REGISTRY.find((item) => item.id === courseId || item.aliases.includes(courseId));
  const safeHole = course ? clampHole(hole, course.holeCount) : Math.max(1, Math.round(hole) || 1);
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
    sha256: plate.sha256,
    visuallyApproved: plate.visuallyApproved,
    usesLegacyAerial: plate.usesLegacyAerial,
  };
}
