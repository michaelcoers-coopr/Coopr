import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import type { GeometryVerification, HoleQuality, LatLon } from '@coopr/domain';
import { resolveHolePlay, TEE_MATCH_METERS } from '@coopr/engine';
import { loadHighCedarsPilot } from '@coopr/course';
import { readDevicePosition } from '../../src/device-position';
import { useLocalStore } from '../../src/local-store';
import { Button, Card, Lines, Muted, Screen, Title } from '../../src/ui';

const pilot = loadHighCedarsPilot();

function verificationFor(decision: 'verified' | 'rejected' | undefined): GeometryVerification {
  if (decision === 'verified') return 'admin_verified';
  if (decision === 'rejected') return 'admin_rejected';
  return 'unverified';
}

function mapNotes(hole: HoleQuality): string[] {
  const tees = hole.teeGeometriesNearStart;
  const notes = [
    tees
      ? `The map shows ${tees === 1 ? 'one tee area' : tees + ' tee areas'} within ${TEE_MATCH_METERS} m of the start. Tee colors aren’t marked.`
      : 'We couldn’t match a tee area to the start of this hole.',
  ];
  if (hole.fairwaysIntersectingLine === 0) notes.push('We couldn’t match a fairway to this hole.');
  if (hole.fairwaysIntersectingLine > 1) notes.push('The route crosses more than one mapped fairway. Check your line from the tee.');

  const sand = hole.bunkersIntersecting;
  const water = hole.hazardsIntersecting;
  const nearby = [
    sand && (sand === 1 ? 'a bunker' : sand + ' bunkers'),
    water && (water === 1 ? 'one water hazard' : water + ' water hazards'),
  ].filter(Boolean);
  if (nearby.length) notes.push(`The map shows ${nearby.join(' and ')} along the route or at the green.`);
  if (!hole.bunkersTaggedToHole && !hole.hazardsTaggedToHole) {
    notes.push('The map doesn’t say which bunkers or water hazards belong to this hole. Check for both before you hit.');
  }
  notes.push(hole.frontCenterBackDerivable
    ? 'We can estimate the front, center and back from the green outline. Check the carry over trouble separately.'
    : 'We can’t estimate the front, center and back of this green from the map.');
  return notes;
}

export default function CourseHole() {
  const params = useLocalSearchParams<{ hole: string }>();
  const holeNumber = Number(params.hole);
  const hole = pilot.quality.find((item) => item.holeNumber === holeNumber);
  const { founderTools, courseReviews, setCourseReview } = useLocalStore();
  const [gpsLine, setGpsLine] = useState<string | null>(null);
  const [player, setPlayer] = useState<LatLon | null>(null);

  if (!founderTools) {
    return (
      <Screen>
        <Title>Course quality</Title>
        <Muted>This screen is not in this build.</Muted>
      </Screen>
    );
  }

  if (!hole) {
    return (
      <Screen>
        <Title>Hole</Title>
        <Muted>That hole is not in the High Cedars 18.</Muted>
      </Screen>
    );
  }

  const green = pilot.features.find((feature) => feature.kind === 'green' && feature.osmId === hole.greenOsmId);
  const decision = courseReviews[hole.holeNumber];
  const verification = verificationFor(decision);
  const play = resolveHolePlay({
    verification,
    player,
    greenRing: green?.rings[0] ?? null,
    manualDistanceYards: null,
    attribution: pilot.attribution,
  });

  return (
    <Screen>
      <Title>{`Hole ${hole.holeNumber}`}</Title>
      <Muted>{`Par ${hole.par ?? '—'}. Stroke index ${hole.strokeIndex ?? '—'}. White tee card ${hole.yardagesByTee.white ?? '—'} yards. Scorecard yardage from the tee, not GPS.`}</Muted>
      <Card>
        <Lines lines={mapNotes(hole)} />
      </Card>
      {play.mode === 'gps' && play.frontYards != null && play.centerYards != null && play.backYards != null ? (
        <Card>
          <Muted>{`Front ${play.frontYards.toFixed(1)} yd. Center ${play.centerYards.toFixed(1)} yd. Back ${play.backYards.toFixed(1)} yd.`}</Muted>
          <Muted>These are estimates from your phone to the green. Checking here won’t log a shot or change your club pick.</Muted>
        </Card>
      ) : (
        <Muted>
          {decision === 'rejected'
            ? 'You rejected this green. This page won’t use it for GPS distances.'
            : !green || player
              ? 'We can’t measure to this green here. Use the scorecard or enter your own distance during play.'
              : decision === 'verified'
                ? 'Green verified. Tap Measure from this phone to check your distance.'
                : 'Check the green against the course before you verify it. GPS distances on this page stay off until then.'}
        </Muted>
      )}
      {gpsLine ? <Muted>{gpsLine}</Muted> : null}
      {founderTools ? (
        <>
          <Button
            label="Verify this green"
            onPress={() => {
              setCourseReview(hole.holeNumber, 'verified');
              setGpsLine(null);
              setPlayer(null);
            }}
          />
          <Button
            label="Reject this green"
            onPress={() => {
              setCourseReview(hole.holeNumber, 'rejected');
              setPlayer(null);
              setGpsLine(null);
            }}
          />
        </>
      ) : (
        <Muted>This screen is not in this build.</Muted>
      )}
      {verification === 'admin_verified' ? (
        <Button
          label="Measure from this phone"
          onPress={() => {
            void readDevicePosition().then((position) => {
              if (!position) {
                setPlayer(null);
                setGpsLine('We couldn’t get your location. Try again or enter the distance during play.');
                return;
              }
              setPlayer(position);
              setGpsLine(null);
            });
          }}
        />
      ) : null}
      <Muted>{pilot.attribution}</Muted>
      <Muted>{`${pilot.osmAttribution}. Map dated ${pilot.osmTimestamp.slice(0, 10)}.`}</Muted>
    </Screen>
  );
}
