import { measure, notes, num, phases, posture, type Clip, type Frame } from './metrics';
import { draw, seek } from './drawing';

export async function report(c: Clip, history: Clip[], name: string) {
  const { PDFDocument, StandardFonts, rgb } = require('pdf-lib/dist/pdf-lib.min.js') as typeof import('pdf-lib');
  const pdf = await PDFDocument.create(),
    page = pdf.addPage([612, 792]),
    font = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.035, 0.1, 0.19),
    lime = rgb(0.76, 0.97, 0.33),
    white = rgb(1, 1, 1),
    muted = rgb(0.75, 0.82, 0.9);
  const text = (str: string, x: number, y: number, size = 12, color = white, strong = false, width = 544) => {
    const face = strong ? bold : font;
    const label = str.replace(/[^\x20-\x7e°–—·]/g, '?');
    page.drawText(label, {
      x,
      y: 792 - y,
      size: Math.min(size, (width * size) / Math.max(1, face.widthOfTextAtSize(label, size))),
      color,
      font: face,
    });
  };
  const m = measure(c),
    n = notes(c);
  page.drawRectangle({ width: 612, height: 792, color: ink });
  text('COOPR   /   SWING REVIEW', 32, 38, 13, lime, true);
  text(new Date().toISOString().slice(0, 10) + ' UTC', 470, 38, 11, muted);
  text([name, c.club].filter(Boolean).join('  /  ') || 'Practice swing', 32, 78, 26, white, true);
  text(m.tempo.toFixed(2) + ' : 1', 32, 132, 39, lime, true);
  text('TEMPO     /     Full-swing reference   3 : 1', 250, 108, 13, white, true);
  text('Back ' + m.back.toFixed(2) + ' s    ·    Down ' + m.down.toFixed(2) + ' s', 250, 130);
  for (let i = 0; i < 3; i++) {
    const x = 32 + 186 * i;
    const img = await pdf.embedJpg(c.stills[i]!);
    const scale = Math.min(174 / img.width, 169 / img.height);
    page.drawRectangle({ x, y: 792 - 322, width: 174, height: 169, color: rgb(0.07, 0.16, 0.27) });
    page.drawImage(img, {
      x: x + (174 - img.width * scale) / 2,
      y: 792 - 322 + (169 - img.height * scale) / 2,
      width: img.width * scale,
      height: img.height * scale,
    });
    text(phases[i]! + '   ' + c.marks[i]!.time.toFixed(2) + ' s', x, 342, 13, lime, true);
    const p = m.poses[i]!;
    text('Torso tilt  ' + num(p.tilt), x, 363);
    text('Knees L / R   ' + num(p.left) + ' / ' + num(p.right), x, 383, 11);
  }
  text(
    'Nose shift   ' +
      num(m.shift, ' ' + m.unit) +
      '     ·     2D camera estimates only. Blank readings lack clear landmarks.',
    32,
    409,
    11,
    muted,
  );
  text('TEMPO HISTORY    /    LAST SIX REVIEWS', 32, 440, 11, lime, true);
  const batch = history.slice(-6);
  batch.forEach((s, i) => {
    const ratio = measure(s).tempo,
      x = 32 + 91 * i;
    page.drawRectangle({ x, y: 792 - 492, width: 70, height: Math.min(40, ratio * 8), color: lime });
    text((s.club || 'Swing') + '  ' + ratio.toFixed(2), x, 509, 10, white, false, 85);
  });
  text('WHAT TO NOTICE', 32, 541, 11, lime, true);
  text(n.highlight + ' ' + n.second, 32, 560);
  text(n.focus, 32, 581, 14, white, true);
  text('NEXT PRACTICE', 32, 614, 11, lime, true);
  n.drills.forEach((d, i) => text(i + 1 + '   ' + d, 32, 637 + i * 20));
  text(
    'Bag simulator median carry   ' + num(c.carry, ' yd') + '    ·    Separate from the filmed shot.',
    32,
    707,
    11,
    muted,
  );
  text(
    'Tempo references   Garmin Tempo Training / Tour Tempo / Effect of slope change (PMID 37066928)',
    32,
    741,
    10,
    muted,
  );
  text('COOPR    /    GOLF PRACTICE', 32, 766, 11, lime, true);
  return pdf.save();
}

export async function movie(v: HTMLVideoElement, c: Clip, progress: (label: string) => void, stop: () => boolean) {
  if (typeof VideoEncoder === 'undefined')
    throw Error('This device cannot encode an MP4 here. The PDF and frame review are available.');
  const { Output, BufferTarget, Mp4OutputFormat, CanvasSource, canEncodeVideo } =
    require('mediabunny') as typeof import('mediabunny');
  if (!(await canEncodeVideo('avc', { width: 1080, height: 1350, bitrate: 4800000 })))
    throw Error('This device cannot encode a 1080 × 1350 MP4. Export a PDF instead.');
  const { pose } = require('./pose') as typeof import('./pose');
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d')!;
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  const source = new CanvasSource(canvas, { codec: 'avc', bitrate: 4800000 });
  output.addVideoTrack(source, { frameRate: 24 });
  const m = measure(c),
    scale = Math.min(788 / c.width, 1350 / c.heightPx);
  const label = (s: string, y: number, size = 26, lime = false) => {
    ctx.fillStyle = lime ? '#c1fa53' : 'white';
    ctx.font = 'bold ' + size + 'px sans-serif';
    ctx.fillText(s, 810, y, 244);
  };
  let frame: Frame = { time: 0, points: [] };
  let trail: { x: number; y: number; score: number }[] = [];
  try {
    await output.start();
    const duration = v.duration;
    for (let i = 0; i < Math.ceil(duration * 24); i++) {
      if (stop()) throw Error('Export canceled.');
      const t = i / 24;
      await seek(v, t);
      if (i % 3 === 0) {
        progress('Drawing swing · ' + Math.floor((100 * t) / duration) + '%');
        frame = { time: t, points: await pose(v).catch(() => []) };
      }
      if (i % 3 === 0) {
        const wrist = frame.points[9];
        if (wrist && wrist.score >= 0.5 && t >= c.marks[0]!.time && t <= c.marks[2]!.time) trail.push(wrist);
        else trail = [];
      }
      const near = c.marks.find((mark) => Math.abs(t - mark.time) <= 1 / 48);
      const points = near?.points ?? frame.points;
      ctx.fillStyle = '#091a30';
      ctx.fillRect(0, 0, 1080, 1350);
      ctx.save();
      ctx.translate((788 - c.width * scale) / 2, (1350 - c.heightPx * scale) / 2);
      ctx.scale(scale, scale);
      ctx.drawImage(v, 0, 0);
      ctx.beginPath();
      ctx.strokeStyle = '#ffcc60';
      ctx.lineWidth = 4 / scale;
      trail.forEach((p, index) => (index ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
      draw(ctx, points, c.marks, t);
      ctx.restore();
      if (trail.length > 1) label('Left wrist trace', 1190, 22);
      const p = posture(points);
      label('COOPR', 100, 48, true);
      label('SWING REVIEW', 149);
      label(c.club || 'Practice', 264, 36);
      label(t.toFixed(2) + ' s', 310);
      label('Torso tilt', 440);
      label(num(p.tilt), 515, 60, true);
      label('Knees L / R', 618);
      label(num(p.left) + ' / ' + num(p.right), 690, 44, true);
      label('2D estimates', 754, 22);
      if (t >= c.marks[2]!.time) {
        label('Tempo', 906);
        label(m.tempo.toFixed(2) + ' : 1', 981, 50, true);
        if (t < c.marks[2]!.time + 1) label('IMPACT', 1100, 39, true);
      } else
        label(t < c.marks[0]!.time ? 'Setup' : t < c.marks[1]!.time ? 'Backswing' : 'Downswing', 933, 33, true);
      if (c.marks.some((s) => s.points[17])) label('Club checkpoints', 1250, 22);
      await source.add(t, Math.min(duration - t, 1 / 24));
    }
    await output.finalize();
    return new Uint8Array(output.target.buffer!);
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  }
}
