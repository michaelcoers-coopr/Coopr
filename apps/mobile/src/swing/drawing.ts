import { visible, type Frame, type Point } from './metrics';
export function seek(v: HTMLVideoElement, t: number) {
  if (Math.abs(v.currentTime - t) < 0.0001 && !v.seeking && v.readyState >= 2) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const done = () => {
      clearTimeout(timeout);
      v.removeEventListener('seeked', ok);
    };
    const ok = () => {
      done();
      resolve();
    };
    const timeout = setTimeout(() => {
      done();
      reject(Error('Could not read this frame. Try a shorter MP4.'));
    }, 5000);
    v.addEventListener('seeked', ok);
    v.currentTime = t;
  });
}
export function draw(ctx: CanvasRenderingContext2D, points: Point[], marks: Frame[] = [], until = Infinity) {
  const line = (a: Point | undefined, b: Point | undefined, color: string) => {
    if (!visible(a) || !visible(b)) return;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };
  ctx.save();
  ctx.lineWidth = 3 / ctx.getTransform().a;
  ctx.lineCap = 'round';
  for (const [a, b] of [
    [5, 6],
    [5, 7],
    [7, 9],
    [6, 8],
    [8, 10],
    [5, 11],
    [6, 12],
    [11, 12],
    [11, 13],
    [13, 15],
    [12, 14],
    [14, 16],
  ] as const)
    line(points[a], points[b], '#c1fa53');
  ctx.setLineDash([7 / ctx.getTransform().a, 5 / ctx.getTransform().a]);
  marks.forEach((m, i) => {
    if (i && m.time <= until) line(marks[i - 1]?.points[17], m.points[17], '#53eaff');
  });
  points.forEach((p, i) => {
    if (!visible(p) || (i > 0 && i < 5)) return;
    ctx.beginPath();
    ctx.fillStyle = i === 17 ? '#53eaff' : 'white';
    ctx.arc(p.x, p.y, (i === 17 ? 6 : 4) / ctx.getTransform().a, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}
export function still(v: HTMLVideoElement, frame: Frame) {
  const c = document.createElement('canvas'),
    scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
  c.width = v.videoWidth * scale;
  c.height = v.videoHeight * scale;
  const ctx = c.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.drawImage(v, 0, 0);
  draw(ctx, frame.points);
  return c.toDataURL('image/jpeg', 0.86);
}
