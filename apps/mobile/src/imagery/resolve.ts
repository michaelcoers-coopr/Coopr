export type ImageryView = 'cinematic' | 'tactical';

/**
 * One hole picture. New art drops in here.
 * Paths follow courses/<course>/hole-NN/{cinematic,tactical,thumbnail}.
 * The screen asks this module what to show. It does not pick files itself.
 */
export interface HoleImagery {
  courseId: 'auburn' | 'high-cedars';
  hole: number;
  requested: ImageryView;
  /** The plate that actually exists today. */
  kind: ImageryView;
  metric: boolean;
  registration: 'validated' | 'none';
  source: string;
  attribution: string;
  date: string;
  /** Shot lines are drawn only on a metric plate with a validated registration. */
  allowOverlays: boolean;
}

const AUBURN = {
  source: 'Course illustration',
  attribution: 'Auburn Golf Course hole illustration',
  date: '2024',
} as const;

const CEDARS = {
  source: 'USDA NAIP',
  attribution: 'Imagery: USDA NAIP, 2023',
  date: '2023',
} as const;

export function resolveHoleImagery(courseId: 'auburn' | 'high-cedars', hole: number, requested: ImageryView): HoleImagery {
  const safeHole = Math.min(18, Math.max(1, Math.round(hole)));
  if (courseId === 'high-cedars') {
    return {
      courseId,
      hole: safeHole,
      requested,
      kind: requested,
      metric: true,
      registration: 'validated',
      source: CEDARS.source,
      attribution: CEDARS.attribution,
      date: CEDARS.date,
      allowOverlays: true,
    };
  }
  return {
    courseId,
    hole: safeHole,
    requested,
    kind: 'cinematic',
    metric: false,
    registration: 'none',
    source: AUBURN.source,
    attribution: AUBURN.attribution,
    date: AUBURN.date,
    allowOverlays: false,
  };
}
