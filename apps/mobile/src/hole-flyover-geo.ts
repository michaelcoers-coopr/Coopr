import type { LatLon } from '@coopr/domain';
import {
  closestPointOnSegment,
  destinationPoint,
  distanceToRingYards,
  distanceYards,
  pointInRing,
  ringCentroid,
  shotBearing,
} from '@coopr/engine';

export const YARDAGE_MARKS = [150, 200, 250, 300] as const;
export const ARC_SPREAD_DEG = 42;
export const ARC_STEPS = 28;
export const HOLE_CORRIDOR_YARDS = 55;
export const ON_HOLE_YARDS = 800;
export const PLAY_PITCH = 55;
export const TEE_PITCH = 65;
export const FLAT_PITCH = 0;
export const FLYOVER_DURATION_MS = 3500;
export const TEE_BEHIND_YARDS = 22;

export interface MapCamera {
  center: LatLon;
  pitch: number;
  heading: number;
  altitude: number;
  zoom: number;
}

export interface YardageArc {
  yards: number;
  kind: 'mark' | 'driver';
  points: LatLon[];
  labelAt: LatLon;
  label: string;
}

export interface HazardCallout {
  kind: 'bunker' | 'hazard';
  at: LatLon;
  reachYards: number;
  carryYards: number;
  estimated: boolean;
  label: string;
}

export interface FlyoverStep {
  camera: MapCamera;
  durationMs: number;
}

function finitePoint(point: LatLon | null | undefined): point is LatLon {
  return point != null && Number.isFinite(point.lat) && Number.isFinite(point.lon);
}

export function lineLengthYards(line: readonly LatLon[]): number {
  let walked = 0;
  for (let index = 1; index < line.length; index += 1) {
    walked += distanceYards(line[index - 1]!, line[index]!);
  }
  return walked;
}

export function holeHeading(line: readonly LatLon[], fallback?: number | null): number | null {
  const bearing = shotBearing(line);
  if (bearing != null) return bearing;
  return fallback != null && Number.isFinite(fallback) ? fallback : null;
}

/** Circular arc at a constant ground distance, centered on the hole heading. */
export function yardageArcPoints(
  origin: LatLon,
  bearing: number,
  yards: number,
  spreadDeg = ARC_SPREAD_DEG,
  steps = ARC_STEPS,
): LatLon[] {
  if (!finitePoint(origin) || !Number.isFinite(bearing) || !Number.isFinite(yards) || yards <= 0) return [];
  const count = Math.max(8, steps);
  const points: LatLon[] = [];
  for (let index = 0; index <= count; index += 1) {
    const heading = bearing - spreadDeg + (index / count) * spreadDeg * 2;
    points.push(destinationPoint(origin, heading, yards));
  }
  return points;
}

export function yardageArcs(input: {
  origin: LatLon;
  bearing: number;
  holeYards: number;
  driverCarryYards?: number | null;
}): YardageArc[] {
  if (!finitePoint(input.origin) || !Number.isFinite(input.bearing) || !Number.isFinite(input.holeYards)) return [];
  const arcs: YardageArc[] = [];
  for (const yards of YARDAGE_MARKS) {
    if (yards >= input.holeYards) continue;
    const points = yardageArcPoints(input.origin, input.bearing, yards);
    const labelAt = destinationPoint(input.origin, input.bearing, yards);
    arcs.push({ yards, kind: 'mark', points, labelAt, label: String(yards) });
  }
  const driver = input.driverCarryYards;
  if (driver != null && Number.isFinite(driver) && driver > 0 && driver < input.holeYards) {
    const yards = Math.round(driver);
    const points = yardageArcPoints(input.origin, input.bearing, driver);
    const labelAt = destinationPoint(input.origin, input.bearing, driver);
    arcs.push({
      yards: driver,
      kind: 'driver',
      points,
      labelAt,
      label: `Driver ${yards}`,
    });
  }
  return arcs;
}

export function driverCarryFromBag(
  numbers: readonly { label: string; metric: string; yards: number }[],
): number | null {
  const driver = numbers.find((row) => {
    const name = row.label.toLowerCase().split(' · ')[0]!.replace(/[\s-]/g, '');
    return name === 'driver' && row.metric === 'carry' && Number.isFinite(row.yards) && row.yards > 0;
  });
  return driver ? driver.yards : null;
}

function altitudeForHole(holeYards: number, pitch: number): number {
  const yards = Number.isFinite(holeYards) && holeYards > 0 ? holeYards : 360;
  const base = Math.max(280, yards * 1.15);
  return pitch >= 60 ? Math.max(90, base * 0.28) : pitch <= 0 ? base * 1.15 : base * 0.72;
}

function zoomForHole(holeYards: number): number {
  const yards = Number.isFinite(holeYards) && holeYards > 0 ? holeYards : 360;
  return Math.max(14, Math.min(17.4, 17.6 - Math.log2(Math.max(yards, 160) / 220)));
}

export function playCamera(input: {
  tee: LatLon;
  green: LatLon;
  bearing: number;
  holeYards: number;
  pitch?: number;
}): MapCamera {
  const pitch = input.pitch ?? PLAY_PITCH;
  return {
    center: {
      lat: (input.tee.lat + input.green.lat) / 2,
      lon: (input.tee.lon + input.green.lon) / 2,
    },
    pitch,
    heading: input.bearing,
    altitude: altitudeForHole(input.holeYards, pitch),
    zoom: zoomForHole(input.holeYards),
  };
}

export function teeViewCamera(input: { tee: LatLon; bearing: number; holeYards: number }): MapCamera {
  return {
    center: destinationPoint(input.tee, input.bearing + 180, TEE_BEHIND_YARDS),
    pitch: TEE_PITCH,
    heading: input.bearing,
    altitude: altitudeForHole(input.holeYards, TEE_PITCH),
    zoom: Math.min(18.2, zoomForHole(input.holeYards) + 0.8),
  };
}

/** Behind the tee, up the fairway past the landing zone, then the playable angled view. */
export function flyoverWaypoints(input: {
  tee: LatLon;
  green: LatLon;
  bearing: number;
  holeYards: number;
}): FlyoverStep[] {
  const holeYards = input.holeYards;
  const landingYards = Math.min(Math.max(160, holeYards * 0.55), Math.max(80, holeYards - 40));
  const approachYards = Math.max(landingYards + 20, holeYards - 45);
  const start = teeViewCamera(input);
  const landing: MapCamera = {
    center: destinationPoint(input.tee, input.bearing, landingYards),
    pitch: 58,
    heading: input.bearing,
    altitude: altitudeForHole(holeYards, 58) * 0.85,
    zoom: zoomForHole(holeYards) + 0.3,
  };
  const approach: MapCamera = {
    center: destinationPoint(input.tee, input.bearing, Math.min(approachYards, holeYards)),
    pitch: 52,
    heading: input.bearing,
    altitude: altitudeForHole(holeYards, 52) * 0.7,
    zoom: zoomForHole(holeYards) + 0.45,
  };
  const settle = playCamera(input);
  const slice = Math.round(FLYOVER_DURATION_MS / 3);
  return [
    { camera: start, durationMs: 0 },
    { camera: landing, durationMs: slice },
    { camera: approach, durationMs: slice },
    { camera: settle, durationMs: FLYOVER_DURATION_MS - slice * 2 },
  ];
}

export function distanceToLineYards(point: LatLon, line: readonly LatLon[]): number {
  if (!finitePoint(point) || line.length < 2) return Number.POSITIVE_INFINITY;
  let best = Number.POSITIVE_INFINITY;
  for (let index = 1; index < line.length; index += 1) {
    const nearest = closestPointOnSegment(point, line[index - 1]!, line[index]!);
    best = Math.min(best, distanceYards(point, nearest));
  }
  return best;
}

/** Keep a polygon on this hole only when its centroid is nearer this centerline than any other hole. */
export function centroidBelongsToHole(
  ring: readonly LatLon[],
  holeLine: readonly LatLon[],
  otherLines: readonly (readonly LatLon[])[],
): boolean {
  const centroid = ringCentroid(ring);
  if (!centroid) return false;
  const own = distanceToLineYards(centroid, holeLine);
  if (!Number.isFinite(own)) return false;
  for (const other of otherLines) {
    if (other.length < 2) continue;
    if (distanceToLineYards(centroid, other) < own) return false;
  }
  return true;
}

export function hazardPastGreen(tee: LatLon, green: LatLon, ring: readonly LatLon[]): boolean {
  const distances = hazardDistances(tee, ring);
  if (!distances) return true;
  return distances.reachYards > distanceYards(tee, green);
}

/** Live GPS is the measuring origin only when the player is actually near this hole. */
export function originForHole(player: LatLon | null | undefined, tee: LatLon, green: LatLon): LatLon {
  if (
    finitePoint(player) &&
    (distanceYards(player, tee) <= ON_HOLE_YARDS || distanceYards(player, green) <= ON_HOLE_YARDS)
  ) {
    return player;
  }
  return tee;
}

export function ringAlongHole(ring: readonly LatLon[], line: readonly LatLon[], corridorYards = HOLE_CORRIDOR_YARDS): boolean {
  if (ring.length < 3 || line.length < 2) return false;
  for (const point of ring) {
    for (let index = 1; index < line.length; index += 1) {
      const nearest = closestPointOnSegment(point, line[index - 1]!, line[index]!);
      if (distanceYards(point, nearest) <= corridorYards) return true;
    }
  }
  const centroid = ringCentroid(ring);
  if (!centroid) return false;
  for (let index = 1; index < line.length; index += 1) {
    const nearest = closestPointOnSegment(centroid, line[index - 1]!, line[index]!);
    if (distanceYards(centroid, nearest) <= corridorYards) return true;
  }
  return false;
}

export function hazardDistances(from: LatLon, ring: readonly LatLon[]): { reachYards: number; carryYards: number } | null {
  if (!finitePoint(from) || ring.length < 3) return null;
  const inside = pointInRing(from, ring);
  const reach = inside ? 0 : distanceToRingYards(from, ring);
  if (reach == null || !Number.isFinite(reach)) return null;
  let carry = 0;
  for (const point of ring) {
    if (!finitePoint(point)) continue;
    carry = Math.max(carry, distanceYards(from, point));
  }
  if (!(carry > 0) || !Number.isFinite(carry)) return null;
  return { reachYards: reach, carryYards: carry };
}

export function hazardIsEstimated(input: {
  featuresVerified: boolean;
  basis?: 'card' | 'osm' | 'estimated' | null;
}): boolean {
  return input.featuresVerified !== true || input.basis === 'estimated';
}

export function hazardCalloutLabel(input: {
  kind: string;
  reachYards: number;
  carryYards: number;
  estimated: boolean;
}): string {
  const reach = Math.round(input.reachYards);
  const carry = Math.round(input.carryYards);
  const yards = reach === carry ? `${reach}` : `${reach}–${carry}`;
  const name = input.kind === 'hazard' ? 'Hazard' : 'Bunker';
  return input.estimated ? `${name} Est. ${yards}` : `${name} ${yards}`;
}

export function hazardCallouts(input: {
  from: LatLon;
  green?: LatLon | null;
  rings: readonly { kind: 'bunker' | 'hazard'; ring: readonly LatLon[]; basis?: 'card' | 'osm' | 'estimated' | null }[];
  featuresVerified: boolean;
}): HazardCallout[] {
  const callouts: HazardCallout[] = [];
  const heading = input.green && shotBearing([input.from, input.green]);
  for (const item of input.rings) {
    const distances = hazardDistances(input.from, item.ring);
    const at = ringCentroid(item.ring);
    if (!distances || !at) continue;
    // Filter labels only. Keep overlapping rings and any part still ahead.
    if (input.green && distances.reachYards > 0) {
      if (heading == null || distances.reachYards > distanceYards(input.from, input.green)) continue;
      if (!item.ring.some(point => {
        const direction = shotBearing([input.from, point]);
        return direction != null && Math.cos((direction - heading) * Math.PI / 180) > 1e-10;
      })) continue;
    }
    const estimated = hazardIsEstimated({ featuresVerified: input.featuresVerified, basis: item.basis });
    callouts.push({
      kind: item.kind,
      at,
      reachYards: distances.reachYards,
      carryYards: distances.carryYards,
      estimated,
      label: hazardCalloutLabel({
        kind: item.kind,
        reachYards: distances.reachYards,
        carryYards: distances.carryYards,
        estimated,
      }),
    });
  }
  return callouts.sort((a, b) => a.reachYards - b.reachYards);
}

export function mapTypeForPlatform(os: string): 'satelliteFlyover' | 'satellite' {
  return os === 'ios' ? 'satelliteFlyover' : 'satellite';
}
