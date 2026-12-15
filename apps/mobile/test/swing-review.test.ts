import { describe, it, expect } from 'vitest';
import { measure, notes, posture, type Clip, type Frame } from '../src/swing/metrics';

function fixture(): Clip {
  const frame = (time: number, x: number): Frame => ({ time, points: [{ x, y: 100, score: 0.95 }] });
  return {
    marks: [frame(0, 20), frame(0.9, 45), frame(1.2, 40)],
    height: 72,
    heightPx: 800,
    width: 500,
    scale: 600,
    club: '7i',
    carry: 145,
    stills: [],
  };
}
describe('Swing review', () => {
  it('uses the marked time intervals and a separate upright reference', () => {
    const c = fixture();
    expect(measure(c).tempo).toBeCloseTo(3);
    expect(measure(c)).toMatchObject({ shift: 2.4, unit: 'in' });
    expect(measure({ ...c, scale: null })).toMatchObject({ shift: 2.5, unit: '% frame height' });
    expect(measure({ ...c, scale: 50 }).unit).toBe('% frame height');
    expect(notes(c).drills).toHaveLength(3);
  });
  it('withholds estimates for obscured or absent landmarks', () => {
    const c = fixture();
    c.marks[0]!.points[0]!.score = 0.1;
    expect(measure(c).shift).toBeNull();
    expect(posture([])).toEqual({ tilt: null, left: null, right: null });
  });
  it('calculates projected angles, leaving degenerate joints blank', () => {
    const points = Array.from({ length: 17 }, () => ({ x: 10, y: 0, score: 0.9 }));
    points[11]!.y = points[12]!.y = 100;
    points[13]!.y = 200;
    points[15] = { x: 90, y: 200, score: 1 };
    expect(posture(points)).toEqual({ tilt: 0, left: 90, right: null });
  });
  it('rejects missing, reversed and near-identical frames', () => {
    const c = fixture();
    expect(() => measure({ ...c, marks: [] })).toThrow();
    for (const t of [0.9, 0.91, 0.1, NaN]) {
      c.marks[2]!.time = t;
      expect(() => measure(c)).toThrow();
    }
  });
  it('does not use bag carry to score or change a video measurement', () => {
    expect(measure(fixture())).toEqual(measure({ ...fixture(), carry: 300 }));
  });
});
