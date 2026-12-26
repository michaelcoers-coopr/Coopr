import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { createReadStream, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { changeHoleLabel, markScore } from '../src/hole/model';
import { resolveHoleImagery } from '../src/imagery/resolve';

// Point COOPR_QA_DIST at a fresh static Expo web export to require browser coverage.
const DIST = resolve(process.env.COOPR_QA_DIST || join(dirname(fileURLToPath(import.meta.url)), '../dist'));
const CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((path) => existsSync(path));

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
      if (!file.startsWith(DIST + sep) || !existsSync(file) || !statSync(file).isFile()) continue;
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

async function connectChrome(child: ChildProcess): Promise<Cdp> {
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
  return cdp;
}

describe('hole screen elementFromPoint', () => {
  const available = CHROME && ['cedars', 'auburn'].every(course => existsSync(join(DIST, course, 'play.html')));
  it.skipIf(!available && !process.env.COOPR_QA_DIST)('hits play controls, score corrections and all holes at 320, 390, and 430', async () => {
    if (!available) throw new Error('Install Chrome and point COOPR_QA_DIST at a static export with both courses.');
    const { server, port } = await serveDist();
    const profile = mkdtempSync(join(tmpdir(), 'coopr-hole-qa-'));
    const child = spawn(CHROME!, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-background-networking',
      '--user-data-dir=' + profile, '--remote-debugging-port=0', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    const closed = once(child, 'close');
    const failures: string[] = [];
    let connection: Cdp | undefined;
    try {
      const cdp = await connectChrome(child);
      connection = cdp;
      const created = await cdp.send('Target.createTarget', { url: 'about:blank' });
      const attached = await cdp.send('Target.attachToTarget', { targetId: created.targetId, flatten: true });
      const session = String(attached.sessionId);
      const seed = JSON.stringify({ version: 1, settings: { onboarded: true, voice: 'chirpy', handsFree: false, callouts: false, displayName: 'Test golfer' } });
      await cdp.send('Page.enable', {}, session);
      await cdp.send('Runtime.enable', {}, session);
      await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.clear(); localStorage.setItem('coopr.device.v1', ${JSON.stringify(seed)});` }, session);
      await cdp.send('Network.enable', {}, session);
      await cdp.send('Network.setBlockedURLs', { urls: ['https://*'] }, session);
      for (const course of ['cedars', 'auburn']) {
        for (const size of SIZES) {
          await cdp.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 1, mobile: true }, session);
          await cdp.send('Page.navigate', { url: 'about:blank' }, session);
          await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/${course}/play?w=${size.width}` }, session);
          const ready = await cdp.send('Runtime.evaluate', { expression: `new Promise((resolve) => { const start = Date.now(); const tick = () => document.querySelector('[aria-label="Score"]') ? resolve(true) : Date.now() - start > 8000 ? resolve(false) : setTimeout(tick, 50); tick(); })`, awaitPromise: true }, session);
          expect((ready.result as {value?: boolean}).value, `${course} ${size.width} round ready`).toBe(true);
          const read = async (expression: string) => {
            const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, session);
            if (result.exceptionDetails) throw new Error(`${course} ${size.width}: ${JSON.stringify(result.exceptionDetails)}`);
            return (result.result as { value?: unknown }).value;
          };
          const wait = async (name:string) => read(`new Promise((resolve,reject)=>{let n=0;const tick=()=>{if(document.querySelector('[aria-label="'+${JSON.stringify(name)}+'"]'))return requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)));if(++n>100)return reject('Missing '+${JSON.stringify(name)});setTimeout(tick,30)};tick()})`);
          const hit=async(name:string)=>{
            await wait(name);
            await read(`document.querySelector('[aria-label="'+${JSON.stringify(name)}+'"]').scrollIntoView({block:'center'})`);
            const info=await read(`(${HIT_SCRIPT}).probe(${JSON.stringify(name)})`) as {w:number;h:number;owner:string};
            if(info.owner!==name||Math.min(info.w,info.h)<44)failures.push([course,size.width,name,JSON.stringify(info)].join(' '));
            await read(`(${HIT_SCRIPT}).click(${JSON.stringify(name)})`);
          };
          expect(await read("document.body.innerText.includes('Card yardage')")).toBe(true);
          await hit('Notes');await hit('Done');
          await hit('Score');await hit('Birdie');
          await hit('Score');await hit('Undo hole 1');
          await hit('Score');await hit('Par');
          await hit('Next hole');await hit('Holes and scorecard');await hit('Edit hole 1');
          await hit('Clear score');await hit('Done');
          expect(await read("document.body.innerText.includes('#2')")).toBe(true);
          for(let n=1;n<=18;n++){
            await hit('Holes and scorecard');await hit('Hole '+n);
            await read('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
            expect(await read("document.body.innerText.split('\\n')[0]")).toBe('#'+n);
          }
        }
      }
    } finally {
      connection?.close();
      child.kill();
      await closed;
      rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
      await new Promise((resolve) => server.close(() => resolve(undefined)));
    }
    expect(failures).toEqual([]);
  }, 180000);
});
