import { expect, it } from 'vitest';
import { approvedGreens, slopeSamples, type GreenSurvey } from '../src/hole/green-survey';
const green = [
  { x: -1, y: -1 },
  { x: 3, y: -1 },
  { x: 3, y: 3 },
  { x: -1, y: 3 },
];
const demo: GreenSurvey = {
  course: 'auburn',
  hole: 1,
  outline: green,
  source: 'putting-survey',
  rightsReceipt: 'test-only',
  registrationReview: 'test-only',
  origin: { x: 0, y: 0 },
  stepYards: 1,
  heightMm: [
    [0, 10, 20],
    [0, 10, 20],
    [0, 10, 20],
  ],
};
const sample = (change: Partial<GreenSurvey>) => slopeSamples({ ...demo, ...change }, 'auburn', 1, green);
it('uses only registered surveys, never whole-hole terrain or other holes', () => {
  expect(approvedGreens).toEqual([]);
  for (const change of [
    { course: 'high-cedars' as const },
    { hole: 2 },
    { outline: green.slice().reverse() },
    { rightsReceipt: '' },
    { registrationReview: ' ' },
    { stepYards: 0 },
    { origin: { x: 2, y: 0 } },
  ])
    expect(sample(change)).toEqual([]);
});
it('measures downhill from symmetric neighbors on a synthetic plane and omits incomplete areas', () => {
  expect(sample({})[0]?.percent).toBeCloseTo(1.0936, 3);
  expect(sample({})[0]?.downhill).toEqual({ x: -1, y: 0 });
  expect(
    sample({
      heightMm: [
        [30, 30, 30],
        [20, 20, 20],
        [10, 10, 10],
      ],
    })[0]?.downhill,
  ).toEqual({ x: 0, y: 1 });
  expect(
    sample({
      heightMm: [
        [0, 10, 20],
        [null, 10, 20],
        [0, 10, 20],
      ],
    }),
  ).toEqual([]);
  expect(
    sample({
      heightMm: [
        [1, 1, 1],
        [1, 1, 1],
        [1, 1, 1],
      ],
    }),
  ).toEqual([]);
});
