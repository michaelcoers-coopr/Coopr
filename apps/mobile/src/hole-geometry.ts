import type { LatLon, MapFeature } from '@coopr/domain';
import { loadAuburnPilot, loadHighCedarsPilot, type CourseKey } from '@coopr/course';
import { holeOverlay, shotBearing } from '@coopr/engine';
import { holeHonesty, hazardBasisForKind } from './hole-honesty';
import { holeHeading, lineLengthYards, ringAlongHole } from './hole-flyover-geo';

export interface PlayHoleGeometry {
  line: LatLon[];
  fairways: LatLon[][];
  green: LatLon[][];
  bunkers: LatLon[][];
  hazards: LatLon[][];
  bunkerHazards: { kind: 'bunker' | 'hazard'; ring: LatLon[]; basis: 'card' | 'osm' | 'estimated' | null }[];
  bearing: number;
  holeYards: number;
  featuresVerified: boolean;
}

function ringsOf(feature: MapFeature): LatLon[][] {
  return feature.rings.filter((ring) => ring.length >= 3).map((ring) => [...ring]);
}

function pilotFor(course: CourseKey) {
  return course === 'auburn' ? loadAuburnPilot() : loadHighCedarsPilot();
}

/** Lat/lon hole shapes from the open pilot. Nearby bunker polygons stay even when they miss the hole line. */
export function playHoleGeometry(course: CourseKey, holeNumber: number): PlayHoleGeometry | null {
  const pilot = pilotFor(course);
  const overlay = holeOverlay(pilot.features, pilot.record.scorecard, holeNumber);
  if (overlay.line.length < 2) return null;
  const honesty = holeHonesty(course, holeNumber);
  const along = (kind: MapFeature['kind']) =>
    pilot.features.filter((feature) => feature.kind === kind && feature.rings.some((ring) => ringAlongHole(ring, overlay.line)));
  const bunkerFeatures = along('bunker');
  const hazardFeatures = along('hazard');
  const bearing = holeHeading(overlay.line, shotBearing(overlay.line));
  if (bearing == null) return null;
  return {
    line: [...overlay.line],
    fairways: overlay.fairways.flatMap(ringsOf),
    green: overlay.green ? ringsOf(overlay.green) : [],
    bunkers: bunkerFeatures.flatMap(ringsOf),
    hazards: hazardFeatures.flatMap(ringsOf),
    bunkerHazards: [
      ...bunkerFeatures.flatMap((feature) =>
        ringsOf(feature).map((ring) => ({
          kind: 'bunker' as const,
          ring,
          basis: hazardBasisForKind(honesty, 'bunker'),
        })),
      ),
      ...hazardFeatures.flatMap((feature) =>
        ringsOf(feature).map((ring) => ({
          kind: 'hazard' as const,
          ring,
          basis: hazardBasisForKind(honesty, 'hazard'),
        })),
      ),
    ],
    bearing,
    holeYards: lineLengthYards(overlay.line),
    featuresVerified: honesty.featuresVerified,
  };
}
