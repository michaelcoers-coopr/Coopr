import { spawn, type ChildProcess } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { changeHoleLabel, markScore } from '../src/hole/model';
import { resolveHoleImagery } from '../src/imagery/resolve';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../dist');
const CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((path) => existsSync(path));

const SIZES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
];

describe('hole chrome hits', () => {
  it('names the hole that can still be corrected', () => {
    expect(changeHoleLabel(markScore(12, 4), 3)).toBe('Change hole 12 score');
    expect(changeHoleLabel(markScore(12, 4), 12)).toBeNull();
  });

  it('allows overlays only on a registered metric plate', () => {
    expect(resolveHoleImagery('high-cedars', 8, 'tactical')).toMatchObject({
      kind: 'tactical', available: true, metric: true, registration: 'framing-only', allowOverlays: false,
    });
    expect(resolveHoleImagery('high-cedars', 8, 'cinematic')).toMatchObject({
      kind: 'cinematic', available: false, metric: false, registration: 'none', allowOverlays: false,
    });
    expect(resolveHoleImagery('auburn', 3, 'tactical')).toMatchObject({
      kind: 'tactical', available: false, metric: false, allowOverlays: false, registration: 'none',
    });
  });
});

const HIT_SCRIPT = `(() => {
  const labeled = (name) => [...document.querySelectorAll('[aria-label]')].find((el) => el.getAttribute('aria-label') === name);
  const probe = (name) => {
    const el = labeled(name);
    if (!el) return { name, missing: true };
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const top = document.elementFromPoint(x, y);
    const owner = top && top.closest ? top.closest('[aria-label]') : null;
    return {
      name,
      w: Math.round(rect.width),
      h: Math.round(rect.height),
      owner: owner ? owner.getAttribute('aria-label') : null,
      x: Math.round(x),
      y: Math.round(y),
    };
  };
  const click = (name) => {
    const el = labeled(name);
    if (el) el.click();
  };
  return { probe, click, text: document.body.innerText };
})()`;

function serveDist(): Promise<{ server: Server; port: number }> {
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ttf': 'font/ttf' };
  const server = createServer((req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0] || '/');
    const candidates = [clean, `${clean}.html`, join(clean, 'index.html')];
    for (const rel of candidates) {
      const file = normalize(join(DIST, rel));
      if (!file.startsWith(DIST) || !existsSync(file) || !statSync(file).isFile()) continue;
      res.writeHead(200, { 'content-type': types[file.slice(file.lastIndexOf('.'))] || 'application/octet-stream' });
      createReadStream(file).pipe(res);
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({ server, port: typeof address === 'object' && address ? address.port : 0 });
    });
  });
}

class Cdp {
  private ws: WebSocket;
  private next = 0;
  private pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ws.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data)) as { id?: number; result?: unknown; error?: { message: string } };
      if (!message.id || !this.pending.has(message.id)) return;
      const waiter = this.pending.get(message.id)!;
      this.pending.delete(message.id);
      if (message.error) waiter.reject(new Error(message.error.message));
      else waiter.resolve(message.result);
    });
  }

  ready(): Promise<void> {
    return new Promise((resolve) => this.ws.addEventListener('open', () => resolve()));
  }

  send(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<Record<string, unknown>> {
    const id = ++this.next;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: (value) => resolve(value as Record<string, unknown>), reject });
      this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  close(): void {
    this.ws.close();
  }
}

async function launchChrome(): Promise<{ child: ChildProcess; cdp: Cdp }> {
  const child = spawn(CHROME!, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const ws = await new Promise<string>((resolve, reject) => {
    let buffer = '';
    const timer = setTimeout(() => reject(new Error(buffer || 'chrome did not start')), 10000);
    child.stderr?.on('data', (chunk: Buffer) => {
      buffer += chunk.toString();
      const match = buffer.match(/DevTools listening on (ws:\/\/\S+)/);
      if (!match) return;
      clearTimeout(timer);
      resolve(match[1]!);
    });
  });
  const cdp = new Cdp(ws);
  await cdp.ready();
  return { child, cdp };
}

describe('hole screen elementFromPoint', () => {
  it.skipIf(!CHROME || !existsSync(join(DIST, 'cedars/play.html')))('hits Tee, Prev, Next, Undo, Change, Ask, Tools, and Exit at 320, 390, and 430', async () => {
    const { server, port } = await serveDist();
    const { child, cdp } = await launchChrome();
    const created = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const attached = await cdp.send('Target.attachToTarget', { targetId: created.targetId, flatten: true });
    const session = String(attached.sessionId);
    const seed = JSON.stringify({ version: 1, settings: { onboarded: true, voice: 'chirpy', handsFree: false, callouts: false, displayName: 'Mike' } });
    await cdp.send('Page.enable', {}, session);
    await cdp.send('Runtime.enable', {}, session);
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.clear(); localStorage.setItem('coopr.device.v1', ${JSON.stringify(seed)});` }, session);
    const failures: string[] = [];
    try {
      for (const course of ['cedars', 'auburn']) {
        for (const size of SIZES) {
          await cdp.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 1, mobile: true }, session);
          await cdp.send('Page.navigate', { url: 'about:blank' }, session);
          await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/${course}/play?w=${size.width}` }, session);
          await cdp.send('Runtime.evaluate', { expression: `new Promise((resolve) => { const start = Date.now(); const tick = () => document.querySelector('[aria-label="Change tee"]') ? resolve(true) : Date.now() - start > 8000 ? resolve(false) : setTimeout(tick, 50); tick(); })`, awaitPromise: true }, session);
          const read = async (expression: string) => {
            const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, session);
            return (result.result as { value?: unknown }).value;
          };
          const card = await read(`document.body.innerText.includes('CARD YARDS')`) as boolean;
          if (!card) failures.push(`${course} ${size.width} missing card yards label`);
          const names = ['Change tee', 'Choose hole', 'Next hole', 'Score', 'Exit', 'COOPR caddie'];
          for (const name of names) {
            const hit = await read(`(${HIT_SCRIPT}).probe(${JSON.stringify(name)})`) as { missing?: boolean; w: number; h: number; owner: string | null };
            if (hit.missing || hit.w < 56 || hit.h < 56 || hit.owner !== name) failures.push(`${course} ${size.width} ${name} ${JSON.stringify(hit)}`);
          }
          const scoreBox = await read(`(() => { const el = document.querySelector('[aria-label="Score"]'); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`) as { x: number; y: number };
          await read(`(${HIT_SCRIPT}).click('Notes')`);
          const tools = await read(`(${HIT_SCRIPT}).probe('Full tools: GPS, voice, shot marks')`) as { missing?: boolean; h: number; owner: string | null };
          const prev = await read(`(${HIT_SCRIPT}).probe('Previous hole')`) as { missing?: boolean; h: number; owner: string | null };
          if (course === 'cedars' && (tools.missing || tools.h < 56 || tools.owner !== 'Full tools: GPS, voice, shot marks')) failures.push(`${course} ${size.width} tools ${JSON.stringify(tools)}`);
          if (course === 'auburn' && !tools.missing) failures.push(`${course} ${size.width} exposes tools for another course`);
          if (prev.missing || prev.h < 56 || prev.owner !== 'Previous hole') failures.push(`${course} ${size.width} prev ${JSON.stringify(prev)}`);
          await read(`(${HIT_SCRIPT}).click('Close notes')`);
          await read(`(${HIT_SCRIPT}).click('Score')`);
          await new Promise((resolve) => setTimeout(resolve, 40));
          const cancel = await read(`(${HIT_SCRIPT}).probe('Cancel')`) as { missing?: boolean; h: number; owner: string | null };
          if (cancel.missing || cancel.h < 56 || cancel.owner !== 'Cancel') failures.push(`${course} ${size.width} Cancel ${JSON.stringify(cancel)}`);
          const birdie = await read(`(${HIT_SCRIPT}).probe('Birdie')`) as { missing?: boolean; w: number; h: number; owner: string | null };
          if (birdie.missing || birdie.h < 56 || birdie.owner !== 'Birdie') failures.push(`${course} ${size.width} Birdie ${JSON.stringify(birdie)}`);
          await read(`(${HIT_SCRIPT}).click('Birdie')`);
          await new Promise((resolve) => setTimeout(resolve, 40));
          const undo = await read(`(${HIT_SCRIPT}).probe('Undo')`) as { missing?: boolean; h: number; owner: string | null };
          if (undo.missing || undo.h < 56 || undo.owner !== 'Undo') failures.push(`${course} ${size.width} Undo ${JSON.stringify(undo)}`);
          const overlap = await read(`(() => {
            const box = (label) => { const el = document.querySelector('[aria-label="' + label + '"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom }; };
            const hit = (a, b) => a && b && a.x < b.r && a.r > b.x && a.y < b.b && a.b > b.y;
            const undoBox = box('Undo');
            const yard = [...document.querySelectorAll('*')].find((el) => el.childNodes.length === 1 && el.textContent === 'CARD YARDS');
            const yardBox = yard ? yard.parentElement.getBoundingClientRect() : null;
            const yardRect = yardBox ? { x: yardBox.left, y: yardBox.top, r: yardBox.right, b: yardBox.bottom } : null;
            return { yard: hit(undoBox, yardRect), caddie: hit(undoBox, box('COOPR caddie')), dock: hit(undoBox, box('Score')) };
          })()`) as { yard: boolean; caddie: boolean; dock: boolean };
          if (overlap.yard || overlap.caddie || overlap.dock) failures.push(`${course} ${size.width} Undo overlaps ${JSON.stringify(overlap)}`);
          await read(`(${HIT_SCRIPT}).click('Undo')`);
          const undoGone = await read(`!document.querySelector('[aria-label="Undo"]')`) as boolean;
          if (!undoGone) failures.push(`${course} ${size.width} Undo stayed after the tap`);
          await read(`(${HIT_SCRIPT}).click('COOPR caddie')`);
          await read(`(${HIT_SCRIPT}).click('Ask')`);
          const asked = await read(`document.body.innerText.includes('Close caddie') || !!document.querySelector('[aria-label="Typed ask"]')`) as boolean;
          if (!asked) failures.push(`${course} ${size.width} Ask did not open the caddie`);
          if (size.width === 320) {
            const send = await read(`(() => { const el = document.querySelector('[aria-label="Send question"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) }; })()`) as { x: number; r: number; w: number; h: number } | null;
            if (!send || send.x < 0 || send.r > 320 || send.w < 56 || send.h < 56) failures.push(`${course} 320 Send ${JSON.stringify(send)}`);
          }
          await read(`(${HIT_SCRIPT}).click('Close caddie')`);
          await read(`(${HIT_SCRIPT}).click('Score')`);
          await read(`(${HIT_SCRIPT}).click('Birdie')`);
          await read(`(${HIT_SCRIPT}).click('Next hole')`);
          const changeName = await read(`[...document.querySelectorAll('[aria-label]')].map((el) => el.getAttribute('aria-label')).find((label) => (label || '').startsWith('Change hole')) || ''`) as string;
          if (changeName !== 'Change hole 1 score') failures.push(`${course} ${size.width} change named "${changeName}"`);
          await read(`(${HIT_SCRIPT}).click(${JSON.stringify(changeName)})`);
          await new Promise((resolve) => setTimeout(resolve, 80));
          const editing = await read(`!!document.querySelector('[aria-label="Cancel"]')`) as boolean;
          const editedHole = await read(`(document.querySelector('[aria-label="Change tee"]') || {}).innerText || ''`) as string;
          if (!editing || !editedHole.includes('HOLE 01')) failures.push(`${course} ${size.width} edit sheet ${editing} "${editedHole}"`);
          await read(`(${HIT_SCRIPT}).click('Cancel')`);
          await read(`(${HIT_SCRIPT}).click('Choose hole')`);
          const closeHoles = await read(`(${HIT_SCRIPT}).probe('Close holes')`) as { missing?: boolean; h: number; owner: string | null };
          if (closeHoles.missing || closeHoles.h < 56 || closeHoles.owner !== 'Close holes') failures.push(`${course} ${size.width} Close ${JSON.stringify(closeHoles)}`);
          const covered = await read(`(() => { const top = document.elementFromPoint(${scoreBox.x}, ${scoreBox.y}); const owner = top && top.closest ? top.closest('[aria-label]') : null; return owner ? owner.getAttribute('aria-label') : ''; })()`) as string;
          if (covered === 'Score' || covered === 'Raise score') failures.push(`${course} ${size.width} picker left ${covered} on top`);
          for (let number = 1; number <= 18; number += 1) {
            const open = await read(`!!document.querySelector('[aria-label="Hole ${number}"]')`) as boolean;
            if (!open) await read(`(${HIT_SCRIPT}).click('Choose hole')`);
            const hit = await read(`(${HIT_SCRIPT}).probe('Hole ${number}')`) as { missing?: boolean; w: number; h: number; owner: string | null };
            if (hit.missing || hit.w < 56 || hit.h < 56 || hit.owner !== `Hole ${number}`) failures.push(`${course} ${size.width} hole ${number} ${JSON.stringify(hit)}`);
            await read(`(${HIT_SCRIPT}).click('Hole ${number}')`);
            const shown = await read(`(document.querySelector('[aria-label="Change tee"]') || {}).innerText || ''`) as string;
            const expected = `HOLE ${String(number).padStart(2, '0')}`;
            if (!shown.includes(expected)) failures.push(`${course} ${size.width} selected ${number} showed "${shown.trim()}"`);
          }
        }
      }
    } finally {
      cdp.close();
      child.kill();
      await new Promise((resolve) => server.close(() => resolve(undefined)));
    }
    expect(failures).toEqual([]);
  }, 180000);
});
