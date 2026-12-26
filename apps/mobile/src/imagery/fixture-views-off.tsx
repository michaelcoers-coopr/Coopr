import type { ImageryView } from './resolve';
import type { ViewChoice } from './views';

/** Production substitute. No fixture query, label, or borrowed plates. */
export function fixturePlay(_flag: string | string[] | undefined): { on: boolean; choice: ViewChoice | null; pictureCourse: (view: ImageryView | null, courseId: string) => string } {
  return { on: false, choice: null, pictureCourse: (_view, courseId) => courseId };
}

export function FixtureBanner(_props: { on: boolean }) {
  return null;
}
