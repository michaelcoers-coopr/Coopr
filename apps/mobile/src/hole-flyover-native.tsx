import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { LatLon } from '@coopr/domain';
import type { CourseKey } from '@coopr/course';
import { HoleMap } from './hole-map';
import { playHoleGeometry } from './hole-geometry';
import { driverCarryFromBag } from './hole-flyover-geo';
import { useNumbers } from './golf';
import { CourseDrawing } from './hole/course-drawing';
import { playHoleGps } from './events/green';
import { AUBURN_KEY, HIGH_CEDARS_KEY } from './events/types';

export function NativeHoleFlyover({
  course,
  hole,
  tee,
  player,
}: {
  course: CourseKey;
  hole: number;
  tee: string;
  player: LatLon | null;
}) {
  const geometry = useMemo(() => playHoleGeometry(course, hole, tee), [course, hole, tee]);
  const { active } = useNumbers();
  const courseKey = course === 'auburn' ? AUBURN_KEY : HIGH_CEDARS_KEY;
  const decision = playHoleGps(courseKey, hole, player);
  const acceptedPlayer = decision.green ? player : null;
  if (!geometry) return <CourseDrawing course={course} hole={hole} tee={tee} />;
  return (
    <View style={styles.fill}>
      <HoleMap
        playView={{ id: `${course}:${hole}:${tee}`, modeledCardYards: geometry.modeledCardYards }}
        line={geometry.line}
        fairways={geometry.fairways}
        green={geometry.green}
        bunkers={geometry.bunkers}
        hazards={geometry.hazards}
        ellipse={null}
        dispersionLine={[]}
        measure={[]}
        onTap={() => undefined}
        rawLabel=""
        playsLabel=""
        bleed
        orient={{ bearing: geometry.bearing, origin: geometry.line[0]! }}
        player={acceptedPlayer}
        gpsOffHole={decision.offHole}
        driverCarryYards={driverCarryFromBag(active)}
        featuresVerified={geometry.featuresVerified}
        hazardRings={geometry.bunkerHazards}
        flyoverControls
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
