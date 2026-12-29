import { holeOverlay } from '@coopr/engine';
import { loadAuburnPilot } from './auburn-event';
import { auburnCourse, type AuburnTee } from './auburn';
import { highCedarsCourse, highCedarsPlan, type HighCedarsTee } from './high-cedars-course';
import geometry from './fixtures/auburn/geometry.json';
export type CourseKey = 'auburn' | 'high-cedars';
export type XY = { x: number; y: number };
export const yardsBetween = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);
export const mix = (a: XY, b: XY, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export function along(line: XY[], yards: number): XY {
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!,
      b = line[i]!,
      d = yardsBetween(a, b);
    if (!d) continue;
    if (yards <= d) return mix(a, b, yards / d);
    yards -= d;
  }
  return line[line.length - 1]!;
}
type Obstacle = { kind: string; side: string; near: number; far: number; offset: number; mark: XY; ring: XY[] };
function planningRoute(course: CourseKey, n: number, tee: string) {
  const auburn = course === 'auburn';
  const a = auburnCourse.holes[n - 1],
    c = highCedarsCourse.holes[n - 1];
  const hc = auburn ? null : highCedarsPlan(n);
  const raw = auburn ? geometry.holes[String(n) as keyof typeof geometry.holes] : hc;
  const card = auburn ? a?.yards[tee as AuburnTee] : c?.yards[tee as HighCedarsTee];
  if (!a || !c || !raw || !card || !Number.isFinite(card) || card <= 0 || raw.line.length < 2) return null;
  // Local tangent plane, yards. Rotate the mapped hole end to the top of the screen.
  const [lat, lon] = raw.line[0]!;
  const local = ([u, v]: number[]) => ({
    x: (v! - lon!) * 121600 * Math.cos((lat! * Math.PI) / 180),
    y: (u! - lat!) * 121600,
  });
  const end = local(raw.line[raw.line.length - 1]!),
    len = Math.hypot(end.x, end.y);
  if (!len) return null;
  const project = (pair: number[]) => {
    const p = local(pair);
    return { x: (p.x * end.y - p.y * end.x) / len, y: -(p.x * end.x + p.y * end.y) / len };
  };
  const route = raw.line.map(project);
  const shift = route.reduce((sum, p, i) => (i ? sum + yardsBetween(p, route[i - 1]!) : 0), 0) - card;
  let remaining = shift;
  for (let next = 1; next < route.length; next++) {
    const length = yardsBetween(route[next - 1]!, route[next]!);
    if (!length) continue;
    if (remaining < length) {
      const fraction = remaining / length;
      const start = mix(route[next - 1]!, route[next]!, fraction);
      return { auburn, a, c, hc, raw, card, project, route, shift, start, next, fraction };
    }
    remaining -= length;
  }
  return null;
}

/** The planner's estimated start, only where it lies on an existing mapped segment.
 * A card longer than the route cannot tell us where the tee is behind that route. */
export function modeledTeeRoute(course: CourseKey, hole: number, tee: string) {
  const plan = planningRoute(course, hole, tee);
  if (!plan || plan.fraction < 0 || !Number.isFinite(plan.fraction)) return null;
  const { raw, next, fraction, card } = plan;
  const before = raw.line[next - 1]!, after = raw.line[next]!;
  const start = {
    lat: before[0]! + (after[0]! - before[0]!) * fraction,
    lon: before[1]! + (after[1]! - before[1]!) * fraction,
  };
  return { card, line: [start, ...raw.line.slice(next).map(([lat, lon]) => ({ lat: lat!, lon: lon! }))] };
}

export function shotMap(course: CourseKey, n: number, tee: string) {
  const plan = planningRoute(course, n, tee);
  if (!plan) return null;
  const { auburn, a, c, hc, raw, card, project, route, shift, start, next } = plan;
  const green = raw.green.map(project);
  const center = route[route.length - 1]!;
  const line = [start, ...route.slice(next)];
  const ringOf = (ring: readonly { lat: number; lon: number }[]) => ring.map((p) => project([p.lat, p.lon]));
  const pilot = auburn ? loadAuburnPilot() : null;
  const overlay = pilot ? holeOverlay(pilot.features, pilot.record.scorecard, n) : null;
  const fairways = (hc?.fairways ?? overlay?.fairways ?? []).flatMap((f) => f.rings.map(ringOf));
  // These sourced outlines are for display. Don't turn a nearby bunker into a required carry.
  const outlines = (pilot?.features ?? []).flatMap((f) => {
    if (f.kind !== 'bunker' && f.kind !== 'hazard') return [];
    return f.rings
      .map(ringOf)
      .filter(
        (ring) =>
          ring.length >= 3 &&
          ring.some((p) => {
            for (let i = 1; i < route.length; i++) {
              const u = route[i - 1]!,
                v = route[i]!,
                dx = v.x - u.x,
                dy = v.y - u.y;
              const t = Math.max(0, Math.min(1, ((p.x - u.x) * dx + (p.y - u.y) * dy) / (dx * dx + dy * dy || 1)));
              if (yardsBetween(mix(u, v, t), p) < 55) return true;
            }
            return false;
          }),
      )
      .map((ring) => ({ kind: f.kind === 'hazard' ? 'water' : 'bunker', ring }));
  });
  const obstacles: Obstacle[] = [];
  if ('features' in raw) {
    for (const f of raw.features) {
      if (
        !['bunker', 'water'].includes(f.kind) ||
        f.reachYd == null ||
        f.carryYd == null ||
        f.offLineYd == null ||
        f.carryYd <= shift
      )
        continue;
      const middle = (f.reachYd + f.carryYd) / 2;
      const p = along(route, middle),
        q = along(route, middle - 1);
      const side = f.side ?? 'unknown',
        offset = f.offLineYd;
      const k = ((side === 'left' ? -1 : side === 'right' ? 1 : 0) * offset) / Math.max(0.001, yardsBetween(p, q));
      obstacles.push({
        kind: f.kind,
        side,
        near: Math.max(0, Math.round(f.reachYd - shift)),
        far: Math.round(f.carryYd - shift),
        offset,
        mark: { x: p.x - (p.y - q.y) * k, y: p.y + (p.x - q.x) * k },
        ring: [],
      });
    }
  } else {
    for (const f of raw.obstacles) {
      const ring = ringOf(f.rings[0] ?? []);
      if (!ring.length) continue;
      const samples = ring.map((p) => {
        let best = { dist: Infinity, along: 0, side: 'left', p },
          walk = 0;
        for (let i = 1; i < route.length; i++) {
          const u = route[i - 1]!,
            v = route[i]!,
            d = yardsBetween(u, v);
          if (!d) continue;
          const dx = v.x - u.x,
            dy = v.y - u.y;
          const t = Math.max(0, Math.min(1, ((p.x - u.x) * dx + (p.y - u.y) * dy) / (d * d)));
          const dist = yardsBetween(p, mix(u, v, t));
          if (dist < best.dist)
            best = {
              dist,
              along: walk + t * d - shift,
              side: dx * (p.y - u.y) - dy * (p.x - u.x) > 0 ? 'right' : 'left',
              p,
            };
          walk += d;
        }
        return best;
      });
      const closest = samples.sort((x, y) => x.dist - y.dist)[0]!;
      const positions = samples.map((s) => s.along);
      const far = Math.round(Math.max(...positions));
      if (far <= 0) continue;
      const crossing = samples.some((s) => s.side !== closest.side);
      obstacles.push({
        kind: f.kind === 'bunker' ? 'bunker' : 'water',
        side: crossing ? 'crosses' : closest.side,
        near: Math.max(0, Math.round(Math.min(...positions))),
        far,
        offset: crossing ? 0 : closest.dist,
        mark: closest.p,
        ring,
      });
    }
  }
  obstacles.sort((u, v) => u.near - v.near);
  const par = auburn ? a.par : c.par;
  const window = auburn ? a.landing?.[tee as AuburnTee]?.window_yd : null;
  const preferred = window?.length === 2 ? (window[0]! + window[1]!) / 2 : Math.min(230, card * 0.62);
  // Landing guidance only. Do not infer a club, a safe carry, or a live ball position.
  function pick(goal: number) {
    for (let d = goal; d >= 55; d -= 5) {
      if (!obstacles.some((h) => h.offset < 22 && d >= h.near - 20 && d <= h.far + 15)) return along(line, d);
    }
    return null;
  }
  const shot = par === 3 ? center : pick(Math.min(preferred, card - 45));
  const layup =
    par === 3 ? null : pick(Math.min(card * 0.46, (shot ? yardsBetween(start, shot) : preferred) - 35, 180));
  // Longer route option, never a claim that the golfer can fly the intervening hazards.
  const attack = par === 3 || !shot ? null : pick(Math.min(card - 30, preferred + 35, 285));
  const aggressive =
    attack && shot && yardsBetween(start, attack) >= yardsBetween(start, shot) + 15 ? attack : null;
  return { card, start, center, line, green, fairways, obstacles, shot, layup, aggressive, par, window, outlines };
}
export type ShotMap = NonNullable<ReturnType<typeof shotMap>>;

export function carryBand(start: XY, target: XY, profile: { carry: number; low: number; high: number } | null) {
  const d = yardsBetween(start, target);
  if (!profile || d < 1) return null;
  const { low, carry, high } = profile;
  if (![low, carry, high].every(Number.isFinite) || low <= 0 || low > carry || high < carry || low === high)
    return null;
  return {
    low: mix(start, target, low / d),
    median: mix(start, target, carry / d),
    high: mix(start, target, high / d),
  };
}

// Intersect the selected aiming ray with a mapped polygon. Projected course-route
// ranges and straight tee-ray ranges are different, especially on a dogleg.
export function aimRange(start: XY, target: XY, ring: XY[]) {
  const len = yardsBetween(start, target);
  if (len < 1 || ring.length < 3) return null;
  const dx = (target.x - start.x) / len,
    dy = (target.y - start.y) / len;
  const coords = ring.map((p) => ({
    along: (p.x - start.x) * dx + (p.y - start.y) * dy,
    cross: (p.y - start.y) * dx - (p.x - start.x) * dy,
  }));
  const hits: number[] = [];
  for (let i = 0; i < coords.length; i++) {
    const a = coords[i]!,
      b = coords[(i + 1) % coords.length]!;
    if (a.cross === 0) hits.push(a.along);
    if (a.cross > 0 !== b.cross > 0) hits.push(a.along + ((b.along - a.along) * a.cross) / (a.cross - b.cross));
  }
  if (!hits.length || Math.max(...hits) <= 0) return null;
  return { near: Math.max(0, Math.floor(Math.min(...hits))), far: Math.ceil(Math.max(...hits)) };
}

function segmentDistance(p: XY, a: XY, b: XY) {
  const d = yardsBetween(a, b);
  if (d === 0) return yardsBetween(p, a);
  const u = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (d * d);
  return yardsBetween(p, mix(a, b, Math.max(0, Math.min(1, u))));
}

export function assessAim(map: ShotMap, target: XY) {
  const length = yardsBetween(map.start, target);
  return map.obstacles.map((obstacle, index) => {
    const exactLine = aimRange(map.start, target, obstacle.ring);
    const { near, far } = exactLine ?? obstacle;
    const nearTarget =
      yardsBetween(obstacle.mark, target) < 20 ||
      obstacle.ring.some(
        (p, i) => segmentDistance(target, p, obstacle.ring[(i + 1) % obstacle.ring.length]!) < 15,
      );
    const closeToRay =
      segmentDistance(obstacle.mark, map.start, target) < 18 ||
      obstacle.ring.some((p) => segmentDistance(p, map.start, target) < 18);
    const inRoute = obstacle.offset < 22 && obstacle.near <= length + 20;
    const caution = nearTarget || closeToRay || inRoute || Boolean(exactLine && near <= length + 20);
    return { obstacle, index, near, far, onAim: !!exactLine, caution };
  });
}

// Approximate route ends for opt-in practice navigation only. Tee colors are not surveyed.
export function routeEnds(course: CourseKey, hole: number) {
  const line =
    course === 'auburn'
      ? geometry.holes[String(hole) as keyof typeof geometry.holes]?.line
      : highCedarsPlan(hole)?.line;
  if (!line || line.length < 2) return null;
  const point = (p: number[]) => ({ lat: p[0]!, lon: p[1]! });
  return { tee: point(line[0]!), green: point(line[line.length - 1]!) };
}
