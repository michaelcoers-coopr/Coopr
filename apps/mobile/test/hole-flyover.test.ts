import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { destinationPoint, distanceYards, ringCentroid } from '@coopr/engine';
import auburnHole1 from '../../../courses/auburn/hole-01/metadata.json';
import { playHoleGeometry } from '../src/hole-geometry';
import { holeHonesty } from '../src/hole-honesty';
import {
  FLYOVER_DURATION_MS,
  ON_HOLE_YARDS,
  PLAY_PITCH,
  TEE_PITCH,
  YARDAGE_MARKS,
  driverCarryFromBag,
  flyoverWaypoints,
  hazardCalloutLabel,
  hazardCallouts,
  hazardDistances,
  hazardIsEstimated,
  mapTypeForPlatform,
  originForHole,
  playCamera,
  teeViewCamera,
  yardageArcPoints,
  yardageArcs,
} from '../src/hole-flyover-geo';

const here = dirname(fileURLToPath(import.meta.url));

describe('yardage arc geometry', () => {
  const geometry = playHoleGeometry('auburn', 1);

  it('builds Auburn Hole 1 arcs from engine geo math, shorter than the hole', () => {
    expect(geometry).toBeTruthy();
    const tee = geometry!.line[0]!;
    const arcs = yardageArcs({
      origin: tee,
      bearing: geometry!.bearing,
      holeYards: geometry!.holeYards,
      driverCarryYards: 186,
    });
    expect(geometry!.holeYards).toBeGreaterThan(300);
    expect(arcs.filter((arc) => arc.kind === 'mark').map((arc) => arc.yards)).toEqual([...YARDAGE_MARKS]);
    for (const arc of arcs) {
      expect(arc.points.length).toBeGreaterThan(8);
      for (const point of arc.points) {
        expect(distanceYards(tee, point)).toBeCloseTo(arc.yards, 5);
      }
      expect(distanceYards(tee, arc.labelAt)).toBeCloseTo(arc.yards, 5);
    }
    const driver = arcs.find((arc) => arc.kind === 'driver');
    expect(driver?.label).toBe('Driver 186');
    expect(driver?.yards).toBe(186);
  });

  it('drops marks that are not shorter than the hole and skips a missing driver carry', () => {
    const tee = { lat: 47.3358275, lon: -122.2071912 };
    const short = yardageArcs({ origin: tee, bearing: 208.3, holeYards: 180 });
    expect(short.map((arc) => arc.yards)).toEqual([150]);
    expect(short.some((arc) => arc.kind === 'driver')).toBe(false);
    const points = yardageArcPoints(tee, 208.3, 150);
    const rebuilt = destinationPoint(tee, 208.3, 150);
    expect(distanceYards(points[Math.floor(points.length / 2)]!, rebuilt)).toBeLessThan(1);
  });

  it('reads a driver carry from the bag and ignores a driver total', () => {
    expect(driverCarryFromBag([{ label: 'Driver', metric: 'carry', yards: 186 }])).toBe(186);
    expect(driverCarryFromBag([{ label: 'Driver · XR', metric: 'total', yards: 213 }])).toBeNull();
    expect(driverCarryFromBag([{ label: '3 wood', metric: 'carry', yards: 200 }])).toBeNull();
  });

  it('uses live GPS only when the player is near the hole', () => {
    const geometry = playHoleGeometry('auburn', 1)!;
    const tee = geometry.line[0]!;
    const green = geometry.line[geometry.line.length - 1]!;
    const nearby = destinationPoint(tee, geometry.bearing, 40);
    const far = destinationPoint(tee, geometry.bearing + 180, ON_HOLE_YARDS + 50);
    expect(originForHole(nearby, tee, green)).toEqual(nearby);
    expect(originForHole(far, tee, green)).toEqual(tee);
    expect(originForHole(null, tee, green)).toEqual(tee);
  });
});

describe('flyover camera waypoints', () => {
  it('starts behind the tee, walks the fairway, and settles into the angled play view', () => {
    const geometry = playHoleGeometry('auburn', 1)!;
    const tee = geometry.line[0]!;
    const green = geometry.line[geometry.line.length - 1]!;
    const steps = flyoverWaypoints({
      tee,
      green,
      bearing: geometry.bearing,
      holeYards: geometry.holeYards,
    });
    expect(steps).toHaveLength(4);
    expect(steps.reduce((sum, step) => sum + step.durationMs, 0)).toBe(FLYOVER_DURATION_MS);
    expect(FLYOVER_DURATION_MS).toBeGreaterThanOrEqual(3000);
    expect(FLYOVER_DURATION_MS).toBeLessThanOrEqual(4000);
    expect(steps[0]!.camera.pitch).toBe(TEE_PITCH);
    expect(steps[0]!.camera.heading).toBeCloseTo(geometry.bearing, 5);
    expect(distanceYards(steps[0]!.camera.center, tee)).toBeGreaterThan(10);
    expect(distanceYards(steps[0]!.camera.center, tee)).toBeLessThan(40);
    const teeToStart = distanceYards(tee, steps[0]!.camera.center);
    const teeToGreen = distanceYards(tee, green);
    expect(distanceYards(steps[0]!.camera.center, green)).toBeGreaterThan(teeToGreen - teeToStart - 1);
    expect(distanceYards(tee, steps[1]!.camera.center)).toBeGreaterThan(distanceYards(tee, steps[0]!.camera.center));
    expect(distanceYards(tee, steps[2]!.camera.center)).toBeGreaterThan(distanceYards(tee, steps[1]!.camera.center));
    expect(steps[3]!.camera.pitch).toBe(PLAY_PITCH);
    const play = playCamera({ tee, green, bearing: geometry.bearing, holeYards: geometry.holeYards });
    expect(steps[3]!.camera.center.lat).toBeCloseTo(play.center.lat, 6);
    expect(steps[3]!.camera.center.lon).toBeCloseTo(play.center.lon, 6);
    const teeView = teeViewCamera({ tee, bearing: geometry.bearing, holeYards: geometry.holeYards });
    expect(teeView.pitch).toBe(TEE_PITCH);
    expect(mapTypeForPlatform('ios')).toBe('satelliteFlyover');
    expect(mapTypeForPlatform('android')).toBe('satellite');
  });
});

describe('estimated hazard labeling', () => {
  it('computes remaining Auburn bunker distances from OSM polygons and tags them Est.', () => {
    expect(auburnHole1.featuresVerified).toBe(false);
    expect(auburnHole1.hazards.every((hazard) => hazard.basis === 'estimated')).toBe(true);
    const honesty = holeHonesty('auburn', 1);
    expect(honesty.featuresVerified).toBe(false);
    const geometry = playHoleGeometry('auburn', 6)!;
    expect(geometry.bunkers.length).toBeGreaterThan(0);
    const tee = geometry.line[0]!;
    const callouts = hazardCallouts({
      from: tee,
      rings: geometry.bunkerHazards,
      featuresVerified: geometry.featuresVerified,
    });
    expect(callouts.length).toBe(geometry.bunkerHazards.length);
    for (const callout of callouts) {
      expect(callout.estimated).toBe(true);
      expect(callout.label).toMatch(/Est\./);
      expect(callout.reachYards).toBeGreaterThan(0);
      expect(callout.carryYards).toBeGreaterThanOrEqual(callout.reachYards);
      const ring = geometry.bunkerHazards.find((item) => item.kind === callout.kind && Math.abs(hazardDistances(tee, item.ring)!.reachYards - callout.reachYards) < 1e-6);
      expect(ring).toBeTruthy();
      const measured = hazardDistances(tee, ring!.ring)!;
      expect(callout.reachYards).toBeCloseTo(measured.reachYards, 8);
      expect(callout.carryYards).toBeCloseTo(measured.carryYards, 8);
    }
  });

  it('keeps Auburn Hole 1 pills off the four Hole 6 bunkers and drops reach past the green', () => {
    const hole1 = playHoleGeometry('auburn', 1)!;
    const hole6 = playHoleGeometry('auburn', 6)!;
    const hole6Centers = hole6.bunkers.map((ring) => ringCentroid(ring)).filter((point) => point != null);
    expect(hole6Centers.length).toBeGreaterThan(0);
    for (const item of hole1.bunkerHazards) {
      const center = ringCentroid(item.ring);
      expect(center).toBeTruthy();
      expect(hole6Centers.some((other) => distanceYards(center!, other!) < 1)).toBe(false);
    }
    const hole1Tee = hole1.line[0]!;
    const hole1Reaches = hazardCallouts({
      from: hole1Tee,
      rings: hole1.bunkerHazards,
      featuresVerified: hole1.featuresVerified,
    }).map((callout) => Math.round(callout.reachYards));
    expect(hole1Reaches).not.toEqual(expect.arrayContaining([50, 65, 173, 198]));

    for (const course of ['auburn', 'high-cedars'] as const) {
      for (let hole = 1; hole <= 18; hole += 1) {
        const geometry = playHoleGeometry(course, hole);
        if (!geometry) continue;
        const tee = geometry.line[0]!;
        const green = geometry.line[geometry.line.length - 1]!;
        const greenYards = distanceYards(tee, green);
        const callouts = hazardCallouts({
          from: tee,
          rings: geometry.bunkerHazards,
          featuresVerified: geometry.featuresVerified,
        });
        for (const callout of callouts) {
          expect(callout.reachYards, `${course} hole ${hole}`).toBeLessThanOrEqual(greenYards + 0.5);
        }
      }
    }
  });

  it('never invents a hazard number and only drops Est. when features are verified', () => {
    expect(hazardIsEstimated({ featuresVerified: false, basis: 'osm' })).toBe(true);
    expect(hazardIsEstimated({ featuresVerified: true, basis: 'estimated' })).toBe(true);
    expect(hazardIsEstimated({ featuresVerified: true, basis: 'osm' })).toBe(false);
    expect(hazardCalloutLabel({ kind: 'bunker', reachYards: 173.4, carryYards: 193.2, estimated: true })).toBe('Bunker Est. 173–193');
    expect(hazardCalloutLabel({ kind: 'bunker', reachYards: 173.4, carryYards: 193.2, estimated: false })).toBe('Bunker 173–193');
    expect(hazardDistances({ lat: 0, lon: 0 }, [])).toBeNull();
    expect(hazardCallouts({ from: { lat: 0, lon: 0 }, rings: [{ kind: 'bunker', ring: [] }], featuresVerified: false })).toEqual([]);
  });
});

describe('native hole map wiring', () => {
  it('uses satellite flyover, pitch, and flyover controls on the native map', () => {
    const source = readFileSync(join(here, '../src/hole-map.tsx'), 'utf8');
    expect(source).toContain("mapTypeForPlatform(Platform.OS)");
    expect(source).toContain('pitchEnabled');
    expect(source).toContain('rotateEnabled');
    expect(source).toContain('animateCamera');
    expect(source).toContain('Tee View');
    expect(source).toContain('Flyover');
    expect(source).toContain('onPanDrag');
    expect(source).toContain('minHeight: 44');
    expect(source).not.toContain('.getCamera(');
    expect(source).toContain('setCamera');
    expect(source).not.toContain('pitchEnabled={false}');
    expect(source).not.toContain('rotateEnabled={false}');
    const web = readFileSync(join(here, '../src/hole-map.web.tsx'), 'utf8');
    expect(web).toContain("export { HoleMap } from './hole-map-canvas'");
    const canvas = readFileSync(join(here, '../src/hole-map-canvas.tsx'), 'utf8');
    expect(canvas).toContain('Open geometry only. Apple satellite is the phone map.');
  });
});
