import { expect, it } from 'vitest';
import { shotMap, type ShotMap } from '@coopr/course';
import { landingWindow, outlineCoverage } from '../src/hole/landing-window';

const tee = shotMap('auburn', 1, 'white')!;
const map: ShotMap = { ...tee, start: { x: 0, y: 0 }, center: { x: 100, y: 0 }, obstacles: [] };
it('reports leave to center even when a long shot goes past it', () => {
  const aim = { x: 90, y: 0 };
  expect(landingWindow(map, aim, 80, 110)).toMatchObject({ nearLeave: 20, farLeave: 10 });
  expect(landingWindow(map, aim, 110, 80)).toBeNull();
  expect(landingWindow(map, map.start, 80, 100)).toBeNull();
});
it('never upgrades a point estimate to a boundary and checks only the selected aim', () => {
  const base = { kind: 'bunker' as const, ring: [], near: 10, far: 20, mark: { x: 15, y: 0 }, offset: 0, side: 'left' as const };
  const ring = [{ x: 10, y: 3 }, { x: 20, y: 3 }, { x: 20, y: -3 }, { x: 10, y: -3 }];
  const test = { ...map, obstacles: [base, { ...base, ring }] };
  expect(outlineCoverage(test, map.center)).toEqual({ outlines: 1, estimates: 1, crossings: [{ kind: 'bunker', near: 10, far: 20 }] });
  expect(outlineCoverage(test, { x: 5, y: 0 }).crossings).toEqual([]);
  expect(outlineCoverage(test, { x: 10, y: 15 }).crossings).toEqual([]);
});
