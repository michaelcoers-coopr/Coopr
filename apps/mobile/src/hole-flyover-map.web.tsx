import type { LatLon } from '@coopr/domain';
import type { CourseKey } from '@coopr/course';
import { CourseDrawing } from './hole/course-drawing';

/** Web keeps the existing hole drawing. Satellite flyover is a native map. */
export function HoleFlyoverMap({
  course,
  hole,
  tee,
}: {
  course: CourseKey;
  hole: number;
  tee: string;
  player?: LatLon | null;
}) {
  return <CourseDrawing course={course} hole={hole} tee={tee} />;
}
