import { Platform } from 'react-native';
import type { LatLon } from '@coopr/domain';
import type { CourseKey } from '@coopr/course';
import { CourseDrawing } from './hole/course-drawing';

/** Native phones get the satellite flyover. Web keeps the existing drawing. */
export function HoleFlyoverMap({
  course,
  hole,
  tee,
  player,
}: {
  course: CourseKey;
  hole: number;
  tee: string;
  player?: LatLon | null;
}) {
  if (Platform.OS === 'web') return <CourseDrawing course={course} hole={hole} tee={tee} />;
  // Native-only load so web tests never pull react-native-maps.
  const native = require('./hole-flyover-native') as typeof import('./hole-flyover-native');
  return <native.NativeHoleFlyover course={course} hole={hole} tee={tee} player={player ?? null} />;
}
