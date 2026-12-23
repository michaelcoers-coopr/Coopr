import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { scan } from '../src/swing/scan';
import { pose } from '../src/swing/pose';
import { still } from '../src/swing/drawing';

vi.mock('../src/swing/pose', () => ({ pose: vi.fn() }));
vi.mock('../src/swing/drawing', () => ({
  seek: async (v: HTMLVideoElement, t: number) => {
    v.currentTime = t;
  },
  still: vi.fn(() => 'sampled-frame'),
}));
function fixture() {
  return { videoHeight: 640, videoWidth: 480, currentTime: 0, duration: 2 } as HTMLVideoElement;
}
const drawImage = vi.fn();
beforeEach(() => {
  vi.stubGlobal('document', {
    createElement: () => ({ getContext: () => ({ drawImage }), toDataURL: () => 'thumbnail' }),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('discards partial analysis when canceled during landmark inference', async () => {
  let stop = false;
  vi.mocked(pose).mockImplementation(async () => {
    stop = true;
    return [];
  });
  const result = await scan(
    fixture(),
    () => stop,
    () => {},
  );
  expect(result).toBeUndefined();
  expect(drawImage).not.toHaveBeenCalled();
  expect(still).not.toHaveBeenCalled();
});

it('keeps a timeline without fabricated checkpoints if no landmarks are usable', async () => {
  vi.mocked(pose).mockResolvedValue([]);
  const result = await scan(
    fixture(),
    () => false,
    () => {},
  );
  expect(result?.found).toBeNull();
  expect(result?.images).toEqual([]);
  expect(result?.samples).toHaveLength(32);
});

it('refines a single synthetic wrist arc and makes four suggestions for review', async () => {
  vi.mocked(pose).mockImplementation(async (v) => {
    const t = v.currentTime;
    const y =
      t < 0.3
        ? 190
        : t < 1.1
          ? 190 - (155 * (t - 0.3)) / 0.8
          : t < 1.4
            ? 35 + (155 * (t - 1.1)) / 0.3
            : t < 1.9
              ? 190 - (160 * (t - 1.4)) / 0.5
              : 30;
    return Array.from({ length: 17 }, (_, i) => ({
      x: 200,
      y: i === 9 || i === 10 ? y : i === 11 || i === 12 ? 200 : 100,
      score: 1,
    }));
  });
  const result = await scan(
    fixture(),
    () => false,
    () => {},
  );
  expect(result?.found?.marks).toHaveLength(3);
  expect(Math.abs(result!.found!.marks[2]!.time - 1.4)).toBeLessThan(0.04);
  expect(result?.images).toHaveLength(4);
  expect(result!.samples.length).toBeGreaterThan(32);
});
