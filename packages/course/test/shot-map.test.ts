import { expect, it } from 'vitest';
import { shotMap, yardsBetween, along } from '../src/shot-map';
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
