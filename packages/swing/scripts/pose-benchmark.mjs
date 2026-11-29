/**
 * Offline pose fixture builder.
 *
 * MediaPipe Pose is Apache-2.0. This script is the place to run it against
 * openly licensed swing videos and write keypoint JSON for the TypeScript tests.
 * It does not score accuracy. There is no reference swing in this repo.
 *
 * The filmed fixtures are written by mediapipe_pose.py from two CC BY 4.0 clips.
 * This file only rebuilds the synthetic stick figure. It makes no accuracy claim.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'fixtures', 'synthetic-face-on.json');

const times = [0, 100, 250, 450, 800, 900, 1000, 1200, 1400];

function handY(timeMs) {
  if (timeMs <= 0) return 260;
  if (timeMs <= 100) return 220;
  if (timeMs <= 250) return 160;
  if (timeMs <= 450) return 100;
  if (timeMs <= 800) return 40;
  if (timeMs <= 900) return 180;
  if (timeMs <= 1000) return 270;
  if (timeMs <= 1200) return 110;
  return 70;
}

const names = [
  ['nose', 0, 40],
  ['neck', 0, 70],
  ['leftShoulder', -30, 100],
  ['rightShoulder', 30, 100],
  ['leftHip', -20, 200],
  ['rightHip', 20, 200],
  ['leftWrist', -10, 0],
  ['rightWrist', 10, 0],
  ['leftAnkle', -15, 340],
  ['rightAnkle', 15, 340],
];

const frames = times.map((timeMs) => ({
  timeMs,
  joints: names.map(([name, x, y]) => ({
    name,
    x,
    y: name === 'leftWrist' || name === 'rightWrist' ? handY(timeMs) : y,
    confidence: 0.95,
  })),
}));

mkdirSync(dirname(out), { recursive: true });
writeFileSync(
  out,
  `${JSON.stringify(
    {
      id: 'synthetic-face-on',
      source: 'Generated in packages/swing/scripts/pose-benchmark.mjs. Not a filmed golfer.',
      license: 'synthetic — no third-party video. MediaPipe Pose (Apache-2.0) was not executed.',
      accuracyClaim: null,
      frames,
    },
    null,
    2,
  )}\n`,
);
console.log(`Wrote ${out}. MediaPipe was not run. No accuracy claim.`);
