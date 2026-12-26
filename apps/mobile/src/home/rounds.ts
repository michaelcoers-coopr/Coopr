import { auburnCourse, highCedarsCourse } from '@coopr/course';
import { COURSE_CARDS } from '../courses/generated/scorecards';
import type { DeviceSnapshot } from '../device/snapshot';
import { courseIsPlayable, dedicatedPlayPath } from '../imagery/access';

export interface HomeRound {
  courseId: string;
  name: string;
  route: '/auburn/play' | '/cedars/play' | `/c/${string}/play`;
  hole: number;
  tee: string;
  par: number | null;
  toPar: number | null;
  score: number | null;
  roundId: string;
  weather: { latitude: number; longitude: number } | null;
}

function scoreToPar(strokes: readonly (number | null)[], holes: readonly { par: number | null }[]): number | null {
  let total: number | null = null;
  for (const [index, score] of strokes.entries()) {
    if (score == null) continue;
    const par = holes[index]?.par;
    if (par == null) return null;
    total = (total ?? 0) + score - par;
  }
  return total;
}

/** Only the dedicated courses currently have a Home weather integration. */
export function homeRounds(snapshot: Pick<DeviceSnapshot, 'auburnOpen' | 'highCedarsOpen' | 'courseOpen'>): HomeRound[] {
  const rounds: HomeRound[] = [];
  for (const [courseId, name, saved, course, route] of [
    ['auburn', 'Auburn', snapshot.auburnOpen, auburnCourse, '/auburn/play'],
    ['high-cedars', 'High Cedars', snapshot.highCedarsOpen, highCedarsCourse, '/cedars/play'],
  ] as const) {
    if (!saved) continue;
    const { hole, tee, strokes } = saved;
    const card = course.holes[hole - 1];
    rounds.push({
      courseId, name, route, hole, tee, par: card?.par ?? null,
      roundId: ('id' in saved && saved.id) || courseId,
      score: strokes[hole - 1] ?? null, toPar: scoreToPar(strokes, course.holes),
      weather: card ? { latitude: course.latitude, longitude: course.longitude } : null,
    });
  }
  for (const [courseId, saved] of Object.entries(snapshot.courseOpen ?? {})) {
    if (dedicatedPlayPath(courseId)) continue;
    const card = COURSE_CARDS.find(item => item.id === courseId);
    if (!card || !courseIsPlayable(card)) continue;
    rounds.push({
      courseId, name: card.name, route: `/c/${courseId}/play`, hole: saved.hole, tee: '',
      roundId: courseId, par: card.holes.find(item => item.hole === saved.hole)?.par ?? null,
      score: saved.strokes[saved.hole - 1] ?? null, toPar: scoreToPar(saved.strokes, card.holes),
      weather: null,
    });
  }
  return rounds;
}
