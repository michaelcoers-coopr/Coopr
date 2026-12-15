import { expect, it } from 'vitest';
import { shotMap, yardsBetween, along, carryBand, aimRange, assessAim } from '../src/shot-map';
import { auburnCourse } from '../src/auburn';
import { highCedarsCourse } from '../src/high-cedars-course';

it('models each selected tee by routed card length and uses straight distances for taps', () => {
  for (const course of [auburnCourse, highCedarsCourse])
    for (const hole of course.holes)
      for (const [tee, yards] of Object.entries(hole.yards)) {
        const m = shotMap(course === auburnCourse ? 'auburn' : 'high-cedars', hole.hole, tee)!;
        expect(m.line.reduce((n, p, i) => (i ? n + yardsBetween(p, m.line[i - 1]!) : n), 0)).toBeCloseTo(yards, 4);
        expect(m.green.length).toBeGreaterThan(2);
        expect(m.shot, course.name + hole.hole + tee).toBeTruthy();
        if (m.par === 3) {
          expect(m.shot).toEqual(m.center);
          expect(m.layup).toBeNull();
        }
        if (m.layup) expect(yardsBetween(m.start, m.layup)).toBeLessThan(yardsBetween(m.start, m.shot!));
        for (const h of m.obstacles) {
          expect(h.near).toBeLessThanOrEqual(h.far);
          expect(Number.isFinite(h.mark.x + h.mark.y)).toBe(true);
        }
      }
});
it('models Auburn 1 white with three approximate right bunkers and a shorter layup', () => {
  const m = shotMap('auburn', 1, 'white')!;
  expect(m.obstacles.map((o) => [o.kind, o.side, o.near, o.far])).toEqual([
    ['bunker', 'right', 49, 64],
    ['bunker', 'right', 167, 188],
    ['bunker', 'right', 194, 219],
  ]);
  expect(m.obstacles.every((h) => h.mark.x > 0)).toBe(true);
  expect(Math.round(yardsBetween(m.start, m.shot!))).toEqual(235);
  expect(Math.round(yardsBetween(m.shot!, m.center))).toEqual(133);
  expect(m.layup).toBeTruthy();
  expect(shotMap('auburn', 1, 'red')).toBeNull();
  expect(shotMap('high-cedars', 19, 'blue')).toBeNull();
});
it('preserves doglegs but measures a straight target leg', () => {
  const line = [
    { x: 0, y: 0 },
    { x: 0, y: -40 },
    { x: 60, y: -40 },
  ];
  expect(yardsBetween(line[0]!, along(line, 70))).toEqual(50);
});

it('orders route options on every available tee without constructing a longer play on a par 3', () => {
  for (const course of [auburnCourse, highCedarsCourse])
    for (const hole of course.holes)
      for (const tee of Object.keys(hole.yards)) {
        const m = shotMap(course === auburnCourse ? 'auburn' : 'high-cedars', hole.hole, tee)!;
        if (m.par === 3) expect(m.aggressive).toBeNull();
        if (m.aggressive)
          expect(yardsBetween(m.start, m.aggressive)).toBeGreaterThanOrEqual(yardsBetween(m.start, m.shot!) + 15);
        for (const aim of [m.shot, m.layup, m.aggressive])
          if (aim) {
            const checks = assessAim(m, aim);
            expect(checks.length).toBe(m.obstacles.length);
            for (const h of checks) {
              expect(h.near).toBeGreaterThanOrEqual(0);
              expect(h.far).toBeGreaterThanOrEqual(h.near);
            }
          }
      }
});
it('uses actual aiming direction for polygon interception and rejects false intersections behind the tee', () => {
  const tee = { x: 0, y: 0 },
    target = { x: 0, y: -220 };
  const ring = [
    { x: -10, y: -130 },
    { x: 10, y: -130 },
    { x: 10, y: -160 },
    { x: -10, y: -160 },
  ];
  expect(aimRange(tee, target, ring)).toEqual({ near: 130, far: 160 });
  expect(aimRange(tee, { x: 0, y: 50 }, ring)).toBeNull();
  expect(aimRange(tee, { x: 40, y: -40 }, ring)).toBeNull();
  expect(aimRange(tee, tee, ring)).toBeNull();
  expect(aimRange({ x: 0, y: -140 }, target, ring)).toEqual({ near: 0, far: 20 });
});
it('keeps route-only estimates distinct and flags a custom target at a bunker', () => {
  const m = shotMap('auburn', 1, 'white')!;
  const checks = assessAim(m, m.obstacles[1]!.mark);
  expect(checks[1]).toMatchObject({ near: 167, far: 188, onAim: false, caution: true });
  expect(assessAim(m, m.shot!).every((h) => !h.caution)).toBe(true);
});
it('plots measured carry variation along the shot line without inventing lateral dispersion', () => {
  const tee = { x: 20, y: 20 },
    aim = { x: 50, y: 60 },
    p = { carry: 55, low: 45, high: 65 };
  const band = carryBand(tee, aim, p)!;
  expect(yardsBetween(tee, band.low)).toBeCloseTo(45);
  expect(yardsBetween(tee, band.median)).toBeCloseTo(55);
  expect(yardsBetween(tee, band.high)).toBeCloseTo(65);
  expect(carryBand(tee, tee, p)).toBeNull();
  expect(carryBand(tee, aim, null)).toBeNull();
  expect(carryBand(tee, aim, { ...p, low: 56 })).toBeNull();
});
