import { seek, still } from './drawing';
import { detect, type Sample } from './motion';
import { pose } from './pose';

// Keep only small, sampled images in session memory. Never retain a source video URL.
export async function scan(v: HTMLVideoElement, cancelled: () => boolean, progress: (text: string) => void) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 300 / Math.max(v.videoWidth, v.videoHeight));
  canvas.width = Math.round(v.videoWidth * scale);
  canvas.height = Math.round(v.videoHeight * scale);
  const ctx = canvas.getContext('2d')!;
  const samples: Sample[] = [];
  const count = Math.min(100, Math.ceil(v.duration * 16));
  async function read(time: number) {
    await seek(v, time);
    if (cancelled()) return;
    const points = await pose(v);
    if (cancelled()) return;
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    samples.push({ time, points, image: canvas.toDataURL('image/jpeg', 0.67) });
  }
  for (let i = 0; i < count; i++) {
    if (cancelled()) return;
    progress('Scanning swing · ' + Math.round((i / count) * 85) + '%');
    await read((i * v.duration) / count);
  }
  if (cancelled()) return;
  const rough = detect(samples);
  if (rough) {
    progress('Scanning swing · refining timing');
    for (const mark of rough.marks) {
      const step = v.duration / count;
      for (const offset of [-0.75, -0.5, -0.25, 0.25, 0.5, 0.75]) {
        const t = mark.time + step * offset;
        if (cancelled()) return;
        if (t >= 0 && t < v.duration && !samples.some((s) => Math.abs(s.time - t) < 0.001)) await read(t);
      }
    }
    samples.sort((a, b) => a.time - b.time);
  }
  if (cancelled()) return;
  const found = detect(samples);
  const images: string[] = [];
  if (found)
    for (const f of [...found.marks, found.finish]) {
      if (cancelled()) return;
      if (!f) break;
      await seek(v, f.time);
      if (cancelled()) return;
      images.push(still(v, f));
    }
  return { samples, found, images };
}
