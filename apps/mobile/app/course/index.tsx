import { router } from 'expo-router';
import { loadHighCedarsPilot } from '@coopr/course';
import { AERIAL_CREDIT } from '../../src/aerial/project';
import { useLocalStore } from '../../src/local-store';
import { Button, Card, Muted, Screen, Title } from '../../src/ui';

const pilot = loadHighCedarsPilot();

export default function CourseIndex() {
  const { founderTools, courseReviews } = useLocalStore();
  const withGreen = pilot.quality.filter((hole) => hole.greenPolygons === 1).length;
  const withDistances = pilot.quality.filter((hole) => hole.frontCenterBackDerivable).length;
  if (!founderTools) {
    return (
      <Screen>
        <Title>Course quality</Title>
        <Muted>This screen is not in this build.</Muted>
      </Screen>
    );
  }
  return (
    <Screen>
      <Title>High Cedars</Title>
      <Muted>Orting, Washington · 18 holes. Pick a hole to check the map against the course.</Muted>
      <Card>
        <Muted>{`We found a green outline for ${withGreen} of 18 holes. We can estimate the front, center and back on ${withDistances} holes.`}</Muted>
        <Muted>Verify each green before checking GPS distances here. Tee colors are missing from the map. It doesn’t say which bunkers and water hazards belong to each hole.</Muted>
        <Muted>{pilot.attribution}</Muted>
        <Muted>{`${pilot.osmAttribution}. Map dated ${pilot.osmTimestamp.slice(0, 10)}.`}</Muted>
        {process.env.EXPO_PUBLIC_FOUNDER_TOOLS === '1' ? <Muted>{AERIAL_CREDIT}</Muted> : null}
      </Card>
      {pilot.quality.map((hole) => {
        const review = courseReviews[hole.holeNumber];
        const status = hole.greenPolygons !== 1 ? 'Green unclear'
          : review === 'verified' ? 'Green verified'
          : review === 'rejected' ? 'Green rejected' : 'Check green';
        return (
          <Button
            key={hole.holeNumber}
            label={`Hole ${hole.holeNumber} · Par ${hole.par ?? '—'} · ${status}`}
            onPress={() => router.push(`/course/${hole.holeNumber}`)}
          />
        );
      })}
    </Screen>
  );
}
