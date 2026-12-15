import { expect, it } from 'vitest';
import { detect, movement, sampleAt, syncTime, type ReviewClip } from '../src/swing/motion';

const frame = (time: number, y: number) => ({
  time,
  points: Array.from({ length: 17 }, (_, i) => ({
    x: 100,
    y: i === 9 || i === 10 ? y : i === 11 || i === 12 ? 200 : 100,
    score: 1,
  })),
});
const swing = [190, 190, 190, 180, 165, 145, 120, 85, 55, 34, 46, 130, 191, 140, 72, 22, 25].map((y, i) =>
  frame(i / 10, y),
);
function clip(): ReviewClip {
  const d = detect(swing)!;
  return {
    marks: d.marks,
    finish: d.finish,
    height: 72,
    heightPx: 800,
    width: 420,
    scale: 600,
    club: '7i',
    carry: null,
    stills: ['a', 'b', 'c', 'd'],
    samples: swing.map((f) => ({ ...f, image: 'raw' })),
  };
}
it('estimates the top before the higher finish and locates the hand return', () => {
  const c = clip();
  expect(c.marks.map((f) => f.time)).toEqual([0.3, 0.9, 1.2]);
  expect(c.finish?.time).toEqual(1.5);
});
it('abstains for still video, missing wrists and long occlusions', () => {
  expect(detect(swing.map((f) => frame(f.time, 175)))).toBeNull();
  expect(detect(swing.map((f) => ({ ...f, points: [] })))).toBeNull();
  expect(detect(swing.filter((f) => f.time < 0.5 || f.time > 0.8))).toBeNull();
});
it('synchronizes different tempos by phase and prioritizes corrected checkpoints', () => {
  const a = clip(),
    b = clip();
  b.marks = b.marks.map((f) => ({ ...f, time: f.time * 1.2 }));
  expect(syncTime(a, 1.5)).toBeCloseTo(1.05);
  expect(syncTime(b, 1.5)).toBeCloseTo(1.26);
  expect(sampleAt(a, 1).image).toEqual('b');
  expect(sampleAt(a, 3).image).toEqual('d');
  expect(sampleAt({ ...a, finish: null }, 3).image).toEqual('c');
});
it('reports signed screen displacement, converts only with scale, suppresses missing points', () => {
  const c = clip(),
    f = frame(1, 120);
  f.points[11]!.x -= 20;
  f.points[5]!.y -= 40;
  expect(movement(c, f)).toMatchObject({ sway: -1.2, lift: 2.4, unit: 'in' });
  expect(movement({ ...c, scale: null }, f)).toMatchObject({ sway: -1.25, lift: 2.5, unit: '%' });
  f.points[11]!.score = 0;
  expect(movement(c, f).sway).toBeNull();
});

it('rejects ambiguous motion, jumping body scale, lone spikes and unsupported timing', () => {
  const two = [...swing, ...swing.map((f) => ({ ...f, time: f.time + 2 }))];
  expect(detect(two)).toBeNull();
  const jumping = swing.map((f) => ({ ...f, points: f.points.map((p) => ({ ...p })) }));
  jumping[9]!.points[11]!.y = jumping[9]!.points[12]!.y = 350;
  expect(detect(jumping)).toBeNull();
  expect(
    detect([190, 190, 190, 190, 190, 190, 32, 190, 190, 190, 140, 70, 23, 25].map((y, i) => frame(i / 10, y))),
  ).toBeNull();
  expect(detect([...swing, swing[1]!])).toBeNull();
});
