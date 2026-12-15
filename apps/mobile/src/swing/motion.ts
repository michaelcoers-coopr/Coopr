import { visible, type Clip, type Frame, type Point } from './metrics';

export type Sample = Frame & { image: string };
export type ReviewClip = Clip & { samples: Sample[]; finish: Frame | null };
export const steps = ['Start', 'Top', 'Impact', 'Finish'];

function middle(points: Point[], i: number) {
  const a = points[i],
    b = points[i + 1];
  return visible(a) && visible(b) ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null;
}
export function movement(c: Clip, f: Frame) {
  const first = c.marks[0]!.points,
    now = f.points;
  const scaled =
    c.height &&
    c.height >= 30 &&
    c.height <= 96 &&
    c.scale &&
    c.scale >= c.heightPx * 0.25 &&
    c.scale <= c.heightPx;
  const factor = scaled ? c.height! / c.scale! : 100 / c.heightPx;
  const hips = middle(now, 11),
    initial = middle(first, 11),
    chest = middle(now, 5),
    base = middle(first, 5);
  const nose = now[0],
    ref = first[0];
  return {
    unit: scaled ? 'in' : '%',
    sway: hips && initial ? (hips.x - initial.x) * factor : null,
    lift: chest && base ? (base.y - chest.y) * factor : null,
    head: visible(nose) && visible(ref) ? Math.hypot(nose.x - ref.x, nose.y - ref.y) * factor : null,
  };
}

// Wrist position relative to the shoulders removes most global image translation.
// Use the strongest convincing rise-return-rise sequence. A high finish can exceed the top.
export function detect(frames: Frame[]) {
  if (frames.some((f, i) => !Number.isFinite(f.time) || f.time < 0 || (i > 0 && frames[i - 1]!.time >= f.time)))
    return null;
  const track = frames.flatMap((frame) => {
    const p = frame.points,
      shoulders = middle(p, 5),
      hips = middle(p, 11);
    const hand = middle(p, 9) ?? (visible(p[9]) ? p[9] : visible(p[10]) ? p[10] : null);
    if (!shoulders || !hips || !hand) return [];
    const length = Math.hypot(hips.x - shoulders.x, hips.y - shoulders.y);
    if (length < 12) return [];
    return [
      { frame, length, t: frame.time, y: (hand.y - shoulders.y) / length, x: (hand.x - shoulders.x) / length },
    ];
  });
  if (track.length < 9 || track.length < frames.length * 0.45) return null;
  const candidateTops: number[] = [];
  let best: null | { score: number; marks: Frame[]; finish: Frame | null } = null;
  for (let i = 3; i < track.length - 3; i++) {
    const top = track[i]!;
    if (top.y > 0.45 || track[i - 1]!.y < top.y || track[i + 1]!.y < top.y) continue;
    const before = track.slice(0, i).filter((v) => top.t - v.t <= 2.4 && top.t - v.t >= 0.24);
    if (before.length < 2) continue;
    const baseline = before.reduce((a, b) => (a.y > b.y ? a : b));
    const rise = baseline.y - top.y;
    if (rise < 0.68 || baseline.y < 0.55) continue;
    const start = before
      .filter((v) => v.y >= baseline.y - 0.13 * rise && Math.abs(v.x - baseline.x) < 0.42)
      .pop()!;
    const down = track.slice(i + 1).filter((v) => v.t - top.t >= 0.09 && v.t - top.t <= 0.85);
    if (!down.length) continue;
    const impact = down.reduce((a, b) => (a.y > b.y ? a : b));
    if (impact.y < baseline.y - 0.36 * rise || impact.y < 0.42 || impact.t - top.t > top.t - start.t) continue;
    const through = track.filter((v) => v.t > impact.t + 0.09 && v.t <= impact.t + 1.65);
    if (!through.length) continue;
    const finish = through.reduce((a, b) => (a.y < b.y ? a : b));
    if (impact.y - finish.y < 0.42) continue;
    // Require supporting observations along both arcs. A lone wrist glitch or a
    // large change in apparent body scale cannot establish timing.
    const segment = track.filter((v) => v.t >= start.t && v.t <= finish.t);
    if (segment.some((v) => v.length / start.length < 0.55 || v.length / start.length > 1.8)) continue;
    const halfway = top.y + rise * 0.5;
    if (!segment.some((v) => v.t < top.t && v.y < halfway)) continue;
    if (!segment.some((v) => v.t > top.t && v.t < impact.t && v.y < halfway)) continue;
    if (!segment.some((v) => v.t > impact.t && v.t !== finish.t && v.y < impact.y - 0.25)) continue;
    if (segment.some((v, k) => k > 0 && v.t - segment[k - 1]!.t > 0.26)) continue;
    candidateTops.push(top.t);
    const score = rise + impact.y - top.y - Math.abs(start.x - impact.x) * 0.45;
    if (!best || score > best.score)
      best = { score, marks: [start.frame, top.frame, impact.frame], finish: finish.frame };
  }
  // Multiple plausible transitions can be a rehearsal followed by another swing.
  if (candidateTops.length && candidateTops[candidateTops.length - 1]! - candidateTops[0]! > 0.45) return null;
  return best;
}

export function syncTime(c: ReviewClip, position: number) {
  const times = c.marks.map((f) => f.time);
  if (c.finish) times.push(c.finish.time);
  const index = Math.max(0, Math.min(times.length - 2, Math.floor(position)));
  const t = Math.max(0, Math.min(1, position - index));
  return times[index]! * (1 - t) + times[index + 1]! * t;
}
export function sampleAt(c: ReviewClip, position: number) {
  const t = syncTime(c, position);
  const frames: Sample[] = c.marks.map((f, i) => ({ ...f, image: c.stills[i]! }));
  if (c.finish) frames.push({ ...c.finish, image: c.stills[3]! });
  return [...frames, ...c.samples].reduce((a, b) => (Math.abs(a.time - t) <= Math.abs(b.time - t) ? a : b));
}
