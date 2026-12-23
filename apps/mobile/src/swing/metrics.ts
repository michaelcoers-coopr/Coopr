export type Point = { x: number; y: number; score: number };
export type Frame = { time: number; points: Point[] };
export type Clip = {
  club: string;
  marks: Frame[];
  stills: string[];
  height: number | null;
  scale: number | null;
  carry: number | null;
  width: number;
  heightPx: number;
};
export const phases = ['Start', 'Top', 'Impact'];
export const joints = [
  'Nose',
  'Left eye',
  'Right eye',
  'Left ear',
  'Right ear',
  'Left shoulder',
  'Right shoulder',
  'Left elbow',
  'Right elbow',
  'Left wrist',
  'Right wrist',
  'Left hip',
  'Right hip',
  'Left knee',
  'Right knee',
  'Left ankle',
  'Right ankle',
  'Clubhead',
];
export const visible = (p?: Point): p is Point =>
  !!p && p.score >= 0.4 && Number.isFinite(p.x) && Number.isFinite(p.y);
const round = (n: number) => Math.round(n * 10) / 10;
function lean(a: Point | undefined, b: Point | undefined) {
  if (!visible(a) || !visible(b) || Math.hypot(a.x - b.x, a.y - b.y) < 4) return null;
  return round((Math.atan2(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * 180) / Math.PI);
}
function bend(a?: Point, b?: Point, c?: Point) {
  if (!visible(a) || !visible(b) || !visible(c)) return null;
  const u = Math.hypot(a.x - b.x, a.y - b.y),
    v = Math.hypot(c.x - b.x, c.y - b.y);
  if (Math.min(u, v) < 4) return null;
  return round(
    180 -
      (Math.acos(Math.max(-1, Math.min(1, ((a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y)) / (u * v)))) *
        180) /
        Math.PI,
  );
}
export function posture(points: Point[]) {
  const mid = (i: number) => {
    const a = points[i],
      b = points[i + 1];
    return visible(a) && visible(b) ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, score: 1 } : undefined;
  };
  return {
    tilt: lean(mid(5), mid(11)),
    left: bend(points[11], points[13], points[15]),
    right: bend(points[12], points[14], points[16]),
  };
}
export function measure(c: Clip) {
  const [a, b, d] = c.marks;
  if (!a || !b || !d || !(b.time - a.time >= 0.05 && d.time - b.time >= 0.05))
    throw Error('Mark start, top and impact in order, at least 0.05 s apart.');
  const back = b.time - a.time,
    down = d.time - b.time;
  const n = a.points[0],
    m = d.points[0];
  const shift = visible(n) && visible(m) ? Math.hypot(n.x - m.x, n.y - m.y) : null;
  const calibrated = !!(c.scale && c.scale >= c.heightPx * 0.25 && c.height && c.height >= 30 && c.height <= 96);
  return {
    back,
    down,
    tempo: back / down,
    shift: shift === null ? null : round(calibrated ? (shift * c.height!) / c.scale! : (100 * shift) / c.heightPx),
    unit: calibrated ? 'in' : '% frame height',
    poses: c.marks.map((f) => posture(f.points)),
  };
}
export function notes(c: Clip) {
  const m = measure(c),
    ratio = m.tempo;
  const start = m.poses[0]?.tilt,
    impact = m.poses[2]?.tilt;
  const pace = Math.abs(ratio - 3) <= 0.3;
  return {
    highlight: pace
      ? 'Your timing is close to the 3 to 1 reference.'
      : ratio < 3
        ? 'Your backswing is relatively quick.'
        : 'Your backswing is relatively long.',
    second:
      start != null && impact != null
        ? `Torso tilt changed by ${round(Math.abs(impact - start))}° from start to impact.`
        : 'Use a clearer full-body view to compare posture.',
    focus: pace
      ? 'Repeat that rhythm with the same club.'
      : ratio < 3
        ? 'Try a smoother takeaway. Check the timing again.'
        : 'Try a shorter count going back. Keep the transition smooth.',
    drills: [
      '5 slow rehearsals counting three back, one through.',
      '5 easy shots at one target with the same club.',
      'Film 3 swings from the same spot. Compare timing.',
    ],
  };
}
export const num = (x: number | null, unit = '°') => (x == null ? '—' : x + unit);
