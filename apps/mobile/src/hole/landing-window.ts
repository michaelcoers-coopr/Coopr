import { aimRange, mix, yardsBetween, type ShotMap, type XY } from '@coopr/course';

export function landingWindow(map: ShotMap, target: XY, low: number, high: number) {
  const distance = yardsBetween(map.start, target);
  if (![distance, low, high].every(Number.isFinite) || distance < 1 || low <= 0 || low >= high) return null;
  const project = (yards: number) => mix(map.start, target, yards / distance);
  const near = project(low), far = project(high);
  const nearLeave = Math.round(yardsBetween(near, map.center));
  const farLeave = Math.round(yardsBetween(far, map.center));
  return { near, far, nearLeave, farLeave };
}

export function outlineCoverage(map: ShotMap, target: XY) {
  const rings = map.obstacles.filter(o => o.ring.length >= 3);
  const estimates = map.obstacles.length - rings.length;
  const crossings = rings.flatMap(o => {
    const span = aimRange(map.start, target, o.ring);
    return span && span.near <= yardsBetween(map.start, target) ? [{ kind: o.kind, ...span }] : [];
  });
  return { outlines: rings.length, estimates, crossings };
}
