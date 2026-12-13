import * as tf from '@tensorflow/tfjs-core';
import { loadGraphModel } from '@tensorflow/tfjs-converter';
import '@tensorflow/tfjs-backend-cpu';
import '@tensorflow/tfjs-backend-webgl';
import type { Point } from './metrics';
async function load() {
  if (!(await tf.setBackend('webgl').catch(() => false))) await tf.setBackend('cpu');
  await tf.ready();
  const graph = require('./graph.json');
  const raw = atob(require('./weights.json'));
  const data = new Uint8Array(raw.length);
  for (let i = 0; i < data.length; i++) data[i] = raw.charCodeAt(i);
  return loadGraphModel(
    tf.io.fromMemory({
      modelTopology: graph.modelTopology,
      signature: graph.signature,
      weightSpecs: graph.weightsManifest[0].weights,
      weightData: data.buffer,
    }),
  );
}
let pending: ReturnType<typeof load> | undefined;
export async function pose(video: HTMLVideoElement): Promise<Point[]> {
  const net = await (pending ??= load());
  const w = video.videoWidth,
    h = video.videoHeight;
  const scale = 192 / Math.max(w, h),
    dx = (192 - w * scale) / 2,
    dy = (192 - h * scale) / 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'black';
  ctx.fillRect(0, 0, 192, 192);
  ctx.drawImage(video, dx, dy, w * scale, h * scale);
  const output = tf.tidy(() => net.execute(tf.expandDims(tf.browser.fromPixels(canvas), 0)) as tf.Tensor);
  try {
    const values = await output.data();
    return Array.from({ length: 17 }, (_, i) => {
      const x = (values[3 * i + 1]! * 192 - dx) / scale,
        y = (values[3 * i]! * 192 - dy) / scale;
      return { x, y, score: x >= 0 && x <= w && y >= 0 && y <= h ? values[3 * i + 2]! : 0 };
    });
  } finally {
    output.dispose();
  }
}
