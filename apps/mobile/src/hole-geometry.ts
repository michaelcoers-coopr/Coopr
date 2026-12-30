import type { LatLon, MapFeature } from '@coopr/domain';
import { loadAuburnPilot, loadHighCedarsPilot, modeledTeeRoute, type CourseKey } from '@coopr/course';
import { holeOverlay, shotBearing } from '@coopr/engine';
import { holeHonesty, hazardBasisForKind } from './hole-honesty';
import { centroidBelongsToHole, hazardPastGreen, holeHeading, lineLengthYards, ringAlongHole } from './hole-flyover-geo';

export interface PlayHoleGeometry {
  line: LatLon[];
  fairways: LatLon[][];
  green: LatLon[][];
  bunkers: LatLon[][];
  hazards: LatLon[][];
  bunkerHazards: { kind: 'bunker' | 'hazard'; ring: LatLon[]; basis: 'card' | 'osm' | 'estimated' | null }[];
  bearing: number;
  holeYards: number;
  modeledCardYards: number | null;
  featuresVerified: boolean;
}

function ringsOf(feature: MapFeature): LatLon[][] {
  return feature.rings.filter((ring) => ring.length >= 3).map((ring) => [...ring]);
}

function pilotFor(course: CourseKey) {
  return course === 'auburn' ? loadAuburnPilot() : loadHighCedarsPilot();
}

/** Lat/lon hole shapes from the open pilot. Nearby bunker polygons stay even when they miss the hole line. */
export function playHoleGeometry(course: CourseKey, holeNumber: number, selectedTee?: string): PlayHoleGeometry | null {
  const pilot = pilotFor(course);
  const overlay = holeOverlay(pilot.features, pilot.record.scorecard, holeNumber);
  if (overlay.line.length < 2) return null;
  const honesty = holeHonesty(course, holeNumber);
  const otherLines = pilot.record.scorecard
    .map((row) => row.holeNumber)
    .filter((number) => number !== holeNumber)
    .map((number) => holeOverlay(pilot.features, pilot.record.scorecard, number).line)
    .filter((line) => line.length >= 2);
  const tee = overlay.line[0]!;
  const greenPoint = overlay.line[overlay.line.length - 1]!;
  const belongs = (ring: readonly LatLon[]) =>
    ringAlongHole(ring, overlay.line) &&
    centroidBelongsToHole(ring, overlay.line, otherLines) &&
    !hazardPastGreen(tee, greenPoint, ring);
  const along = (kind: MapFeature['kind']) =>
    pilot.features.filter((feature) => feature.kind === kind && feature.rings.some((ring) => belongs(ring)));
  const bunkerFeatures = along('bunker');
  const hazardFeatures = along('hazard');
  // Keep hole ownership on the original routes. Moving tees must never reassign bunkers.
  const modeled = selectedTee ? modeledTeeRoute(course, holeNumber, selectedTee) : null;
  const line = modeled?.line ?? [...overlay.line];
  const bearing = holeHeading(line, shotBearing(line));
  if (bearing == null) return null;
  const bunkerRings = bunkerFeatures.flatMap(ringsOf).filter((ring) => belongs(ring));
  const hazardRings = hazardFeatures.flatMap(ringsOf).filter((ring) => belongs(ring));
  return {
    line,
    fairways: overlay.fairways.flatMap(ringsOf),
    green: overlay.green ? ringsOf(overlay.green) : [],
    bunkers: bunkerRings,
    hazards: hazardRings,
    bunkerHazards: [
      ...bunkerRings.map((ring) => ({
        kind: 'bunker' as const,
        ring,
        basis: hazardBasisForKind(honesty, 'bunker'),
      })),
      ...hazardRings.map((ring) => ({
        kind: 'hazard' as const,
        ring,
        basis: hazardBasisForKind(honesty, 'hazard'),
      })),
    ],
    bearing,
    holeYards: lineLengthYards(line),
    modeledCardYards: modeled?.card ?? null,
    featuresVerified: honesty.featuresVerified,
  };
}
