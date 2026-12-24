import { Text, View } from 'react-native';
import { highCedarsCourse, auburnCourse } from '@coopr/course';
import { stockCall } from '@coopr/engine';
import { useNumbers } from '../golf';
import { courseKeyForName } from '../courses/pick';
import { s, navy, lime } from '../clubhouse';

// Never update the personal scorecard or treat an event starter tee as a GPS reading.
export function EventPick({ course, hole, gps }: { course: string; hole: number; gps?: number }) {
  const { active } = useNumbers();
  const known = courseKeyForName(course);
  const card = known
    ? (course.toLowerCase().includes('auburn') ? auburnCourse : highCedarsCourse).holes[hole - 1]?.yards.white
    : null;
  const yards = gps ?? card;
  const pick = stockCall(active, yards ?? 0, gps == null);
  if (!pick) return null;
  return (
    <View style={{ padding: 14, backgroundColor: navy, borderRadius: 14 }}>
      <Text style={s.body}>
        {gps != null ? 'GPS · estimated center' : 'Tee plan · white card yardage'} · {yards} yd
      </Text>
      <Text style={[s.title, { color: lime }]}>{pick.label}</Text>
      <Text style={s.body}>
        {pick.aim} · {pick.yards} yd {pick.basis}
      </Text>
      <Text style={s.body}>{pick.reason}</Text>
    </View>
  );
}
