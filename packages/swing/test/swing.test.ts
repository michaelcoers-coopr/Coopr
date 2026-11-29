import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  EARLY_EXTENSION_LIFT,
  HEAD_DRIFT_BODIES,
  MIN_FPS,
  MIN_JOINT_CONFIDENCE,
  REVERSE_PIVOT_HIP,
  ageAllowed,
  analyzeSwing,
  detectPhases,
  frameRateCheck,
  frameStride,
  fullBodyInFrame,
  roastLine,
  NORMALIZED_SIZE,
  normalizedSwing,
  orientationFromTransform,
  saveTendencies,
  stubSwingRead,
  syntheticSwing,
  trimSwing,
  type PoseFrame,
} from '../src/index';

const BANNED = [/club ?head/i, /club ?path/i, /mph/i, /sami/i, /sway gap/i, /swing score/i, /roast my swing/i];

function assertMeasured(text: string) {
  for (const pattern of BANNED) expect(text).not.toMatch(pattern);
}

describe('swing phases and tempo', () => {
  it('marks address, top, impact, and finish on a clean face-on sequence', () => {
    const frames = syntheticSwing('none');
    const phases = detectPhases(frames);
    expect(phases.ok).toBe(true);
    if (!phases.ok) return;
    expect(phases.marks.map((mark) => mark.phase)).toEqual(['address', 'top', 'impact', 'finish']);
    expect(phases.marks.map((mark) => mark.timeMs)).toEqual([0, 800, 1000, 1400]);
    const report = analyzeSwing(frames);
    expect(report.ok).toBe(true);
    expect(report.estimated).toBe(true);
    expect(report.measure?.unit).toBe('body');
    expect(report.measure?.backswingMs).toBe(800);
    expect(report.measure?.downswingMs).toBe(200);
    expect(report.measure?.tempoRatio).toBe(4);
    expect(report.cards).toEqual([]);
    expect(report.roast).toBeNull();
    expect(report.caddie).toContain('Estimated tempo 4.0 to 1');
    expect(report.caddie).toContain('800 ms');
    expect(report.caddie).toContain('200 ms');
    assertMeasured(report.caddie ?? '');
  });

  it('trims around the swing and refuses a short clip', () => {
    const frames = syntheticSwing('none');
    expect(trimSwing(frames)).toEqual({ startMs: 0, endMs: 1480 });
    expect(detectPhases(frames.slice(0, 7)).ok).toBe(false);
  });
});

describe('provisional flaw cards', () => {
  it('reports head drift only from the measured shift', () => {
    const report = analyzeSwing(syntheticSwing('head-drift'));
    expect(report.cards.map((card) => card.id)).toEqual(['head-drift']);
    const card = report.cards[0];
    expect(card?.threshold).toBe(HEAD_DRIFT_BODIES);
    expect(card?.measured).toBe(0.22);
    expect(card?.estimated).toBe(true);
    expect(card?.why.startsWith('Estimated.')).toBe(true);
    expect(card?.drill.length).toBeGreaterThan(10);
    expect(report.roast).toContain('0.22');
    assertMeasured(report.roast ?? '');
    assertMeasured(card?.why ?? '');
  });

  it('reports standing up and a reverse hip shift from those measurements', () => {
    const early = analyzeSwing(syntheticSwing('early-extension'));
    expect(early.cards.map((card) => card.id)).toEqual(['early-extension']);
    expect(early.cards[0]?.threshold).toBe(EARLY_EXTENSION_LIFT);
    expect(early.cards[0]?.measured).toBe(0.25);
    const reverse = analyzeSwing(syntheticSwing('reverse-pivot'));
    expect(reverse.cards.map((card) => card.id)).toEqual(['reverse-pivot']);
    expect(reverse.cards[0]?.threshold).toBe(REVERSE_PIVOT_HIP);
    expect(reverse.cards[0]?.measured).toBe(0.2);
  });

  it('does not invent a card when the joint is below the confidence gate', () => {
    const frames = syntheticSwing('head-drift').map((frame) => ({
      ...frame,
      joints: frame.joints.map((joint) => (frame.timeMs === 1000 && joint.name === 'nose' ? { ...joint, confidence: MIN_JOINT_CONFIDENCE - 0.1 } : joint)),
    }));
    const report = analyzeSwing(frames);
    expect(report.ok).toBe(true);
    expect(report.cards.map((card) => card.id)).not.toContain('head-drift');
    expect(report.measure?.head.impact.lateral).toBeNull();
    expect(roastLine([])).toBeNull();
  });

  it('refuses the read when the frames are not confident', () => {
    const report = analyzeSwing(syntheticSwing('low-confidence'));
    expect(report.ok).toBe(false);
    expect(report.cards).toEqual([]);
    expect(report.caddie).toBeNull();
    expect(report.roast).toBeNull();
    expect(saveTendencies(report, '2026-11-29T00:00:00.000Z')).toBeNull();
  });
});

describe('capture checks', () => {
  it('prefers 120 and 240 and refuses a slow clip', () => {
    expect(frameRateCheck(240).note).toContain('cannot set the frame rate');
    expect(frameRateCheck(240)).toMatchObject({ ok: true, preferred: true });
    expect(frameRateCheck(120).preferred).toBe(true);
    expect(frameRateCheck(60)).toMatchObject({ ok: true, preferred: false });
    expect(frameRateCheck(MIN_FPS - 1).ok).toBe(false);
  });

  it('requires the full body inside the frame', () => {
    const inside = poseInBox(40, 40);
    expect(fullBodyInFrame(inside, 400, 480)).toBe(true);
    const clipped = poseInBox(-10, 40);
    expect(fullBodyInFrame(clipped, 400, 480)).toBe(false);
  });

  it('treats 0–1 joints as fractions of the clip size', () => {
    const frame = normalizedSwing('none')[0];
    if (!frame) throw new Error('frame');
    const fitted = {
      ...frame,
      joints: frame.joints.map((point) => ({ ...point, x: 0.5, y: 0.5 })),
    };
    expect(fullBodyInFrame(fitted, NORMALIZED_SIZE.width, NORMALIZED_SIZE.height)).toBe(true);
    expect(fullBodyInFrame(fitted, 1920, 1080)).toBe(true);
    const edge = {
      ...fitted,
      joints: fitted.joints.map((point) => (point.name === 'nose' ? { ...point, x: 0.01 } : point)),
    };
    expect(fullBodyInFrame(edge, NORMALIZED_SIZE.width, NORMALIZED_SIZE.height)).toBe(false);
    expect(frameStride(240)).toBe(4);
    expect(frameStride(120)).toBe(2);
    expect(frameStride(60)).toBe(1);
  });

  it('keeps swing capture behind a 13+ confirmation', () => {
    expect(ageAllowed(true)).toBe(true);
    expect(ageAllowed(false)).toBe(false);
  });
});

describe('normalized vision joints', () => {
  it('reads a 0–1 face-on fixture once x is scaled by the frame aspect', () => {
    const frames = normalizedSwing('reverse-pivot');
    expect(frames.every((frame) => frame.joints.every((point) => Math.abs(point.x) <= 1.5 && point.y <= 1))).toBe(true);
    const pixels = analyzeSwing(syntheticSwing('reverse-pivot'));
    const fitted = analyzeSwing(frames, { size: NORMALIZED_SIZE });
    const square = analyzeSwing(frames);
    expect(fitted.ok).toBe(true);
    expect(fitted.measure?.tempoRatio).toBe(4);
    expect(fitted.cards.find((card) => card.id === 'reverse-pivot')?.measured).toBe(pixels.cards.find((card) => card.id === 'reverse-pivot')?.measured);
    expect(square.cards.find((card) => card.id === 'reverse-pivot')?.measured).not.toBe(fitted.cards.find((card) => card.id === 'reverse-pivot')?.measured);
    const raw = JSON.parse(readFileSync(new URL('../fixtures/normalized-face-on.json', import.meta.url), 'utf8')) as {
      width: number;
      height: number;
      accuracyClaim: null;
      frames: PoseFrame[];
    };
    expect(raw.accuracyClaim).toBeNull();
    expect(analyzeSwing(raw.frames, { size: { width: raw.width, height: raw.height } }).measure?.tempoRatio).toBe(4);
  });

  it('keeps the read when one wrist drops out', () => {
    const frames = syntheticSwing('none').map((frame) => ({
      ...frame,
      joints: frame.joints.map((point) => (point.name === 'leftWrist' ? { ...point, confidence: 0.1 } : point)),
    }));
    const report = analyzeSwing(frames);
    expect(report.ok).toBe(true);
    expect(report.measure?.tempoRatio).toBe(4);
  });
});

describe('handedness', () => {
  it('flags a left-handed reverse pivot and lets a left-handed normal load pass', () => {
    const rightyReverse = syntheticSwing('reverse-pivot');
    expect(analyzeSwing(rightyReverse, { hand: 'right' }).cards.map((card) => card.id)).toContain('reverse-pivot');
    const leftyReverse = rightyReverse.map((frame) => ({
      ...frame,
      joints: frame.joints.map((point) => ({ ...point, x: -point.x })),
    }));
    expect(analyzeSwing(leftyReverse, { hand: 'left' }).cards.map((card) => card.id)).toContain('reverse-pivot');
    expect(analyzeSwing(rightyReverse, { hand: 'left' }).cards.map((card) => card.id)).not.toContain('reverse-pivot');
    expect(analyzeSwing(syntheticSwing('none'), { hand: 'left' }).cards).toEqual([]);
  });

  it('maps a track transform to the upright orientation', () => {
    expect(orientationFromTransform({ a: 0.04, b: 0.99, c: -0.99, d: 0.02 })).toBe('right');
    expect(orientationFromTransform({ a: 0, b: 1, c: -1, d: 0 })).toBe('right');
    expect(orientationFromTransform({ a: 0, b: -1, c: 1, d: 0 })).toBe('left');
    expect(orientationFromTransform({ a: -1, b: 0, c: 0, d: -1 })).toBe('down');
    expect(orientationFromTransform({ a: 1, b: 0, c: 0, d: 1 })).toBe('up');
  });
});

describe('benchmark fixtures', () => {
  it('analyzes the synthetic fixture and the MediaPipe clips without a reference', () => {
    const synthetic = JSON.parse(readFileSync(new URL('../fixtures/synthetic-face-on.json', import.meta.url), 'utf8')) as {
      license: string;
      accuracyClaim: null;
      frames: PoseFrame[];
    };
    expect(synthetic.accuracyClaim).toBeNull();
    expect(synthetic.license).toContain('synthetic');
    const clean = analyzeSwing(synthetic.frames);
    expect(clean.ok).toBe(true);
    expect(clean.measure?.tempoRatio).toBe(4);
    for (const name of ['kanagawa-2023', 'nesnad-2021']) {
      const raw = JSON.parse(readFileSync(new URL(`../fixtures/${name}.json`, import.meta.url), 'utf8')) as {
        license: string;
        accuracyClaim: null;
        pose: string;
        frames: PoseFrame[];
      };
      expect(raw.accuracyClaim).toBeNull();
      expect(raw.license).toContain('CC BY 4.0');
      expect(raw.pose).toContain('MediaPipe');
      expect(raw.frames.length).toBeGreaterThan(8);
      const report = analyzeSwing(raw.frames);
      expect(report.ok).toBe(false);
      expect(report.reason).toBe('The hands did not travel a full swing in the confident frames.');
      expect(report.cards).toEqual([]);
      expect(report.roast).toBeNull();
    }
    const stub = stubSwingRead('file:///on-device/clip.mov');
    expect(stub).toHaveLength(syntheticSwing('none').length);
    expect(JSON.stringify(stub)).not.toContain('file:///');
  });
});

function poseInBox(originX: number, originY: number): PoseFrame {
  const names = ['nose', 'neck', 'leftShoulder', 'rightShoulder', 'leftHip', 'rightHip', 'leftWrist', 'rightWrist', 'leftAnkle', 'rightAnkle'] as const;
  return {
    timeMs: 0,
    joints: names.map((name, index) => ({
      name,
      x: originX + 20 + (index % 3) * 30,
      y: originY + 20 + index * 28,
      confidence: 0.9,
    })),
  };
}
