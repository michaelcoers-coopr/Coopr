import { spawn, type ChildProcess } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { chromeOverlaps, holeChromeLayout, HOLE_HIT, type ChromeBox } from '../src/hole/chrome';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '../dist');
const CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((path) => existsSync(path));

const SIZES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
];

function visible(chrome: ReturnType<typeof holeChromeLayout>, undo: boolean): Array<[string, ChromeBox]> {
  const rows: Array<[string, ChromeBox]> = [
    ['plate', chrome.plate],
    ['home', chrome.home],
    ['prev', chrome.prev],
    ['tee', chrome.tee],
    ['weather', chrome.weather],
    ['ask', chrome.ask],
    ['tools', chrome.tools],
  ];
  if (undo) rows.push(['undo', chrome.undo]);
  return rows;
}

describe('hole chrome hits', () => {
  it('keeps every control at 56px and clear of the others at 320, 390, and 430', () => {
    for (const size of SIZES) {
      for (const undo of [false, true]) {
        const chrome = holeChromeLayout({ screenWidth: size.width, insetTop: 0 });
        const boxes = visible(chrome, undo);
        for (const [name, box] of boxes) {
          expect(box.height, `${size.width} ${name}`).toBeGreaterThanOrEqual(HOLE_HIT);
          if (name !== 'plate' && name !== 'weather' && name !== 'undo') expect(box.width, `${size.width} ${name}`).toBe(HOLE_HIT);
          expect(box.x, name).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width, name).toBeLessThanOrEqual(size.width);
        }
        expect(chrome.plate.width, `${size.width} plate`).toBeGreaterThanOrEqual(220);
        for (let left = 0; left < boxes.length; left += 1) {
          for (let right = left + 1; right < boxes.length; right += 1) {
            expect(chromeOverlaps(boxes[left]![1], boxes[right]![1]), `${size.width} ${boxes[left]![0]} over ${boxes[right]![0]}`).toBe(false);
          }
        }
        const toolsBottom = chrome.tools.y + chrome.tools.height;
        const peek = size.height < 700 ? 160 : 220;
        expect(toolsBottom, `${size.width} tools under drawer`).toBeLessThan(size.height - peek);
      }
    }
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
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('coopr.device.v1', ${JSON.stringify(seed)});` }, session);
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
          const names = ['Change tee', 'Previous hole', 'Next hole', 'Ask', 'Full tools: GPS, voice, shot marks', 'Exit'];
          for (const name of names) {
            const hit = await read(`(${HIT_SCRIPT}).probe(${JSON.stringify(name)})`) as { missing?: boolean; w: number; h: number; owner: string | null };
            if (hit.missing || hit.w < 56 || hit.h < 56 || hit.owner !== name) failures.push(`${course} ${size.width} ${name} ${JSON.stringify(hit)}`);
          }
          await read(`(${HIT_SCRIPT}).click('Birdie')`);
          await new Promise((resolve) => setTimeout(resolve, 50));
          const undo = await read(`(${HIT_SCRIPT}).probe('Undo')`) as { missing?: boolean; w: number; h: number; owner: string | null };
          if (undo.missing || undo.w < 56 || undo.h < 56 || undo.owner !== 'Undo') failures.push(`${course} ${size.width} Undo ${JSON.stringify(undo)}`);
          await read(`(${HIT_SCRIPT}).click('Undo')`);
          await new Promise((resolve) => setTimeout(resolve, 50));
          const scoreText = await read(`(document.querySelector('[aria-label="Score"]') || {}).innerText || ''`) as string;
          if (scoreText.trim() !== 'Score') failures.push(`${course} ${size.width} Undo click left "${scoreText}"`);
          await read(`(${HIT_SCRIPT}).click('Ask')`);
          await new Promise((resolve) => setTimeout(resolve, 80));
          const asked = await read(`document.body.innerText.includes('Close caddie') || !!document.querySelector('[aria-label="Typed ask"]')`) as boolean;
          if (!asked) failures.push(`${course} ${size.width} Ask did not open the caddie`);
          await read(`(${HIT_SCRIPT}).click('Close caddie')`);
          await new Promise((resolve) => setTimeout(resolve, 40));
          await read(`(${HIT_SCRIPT}).click('Birdie')`);
          await read(`(${HIT_SCRIPT}).click('Next hole')`);
          await cdp.send('Runtime.evaluate', { expression: `new Promise((resolve) => { const start = Date.now(); const tick = () => [...document.querySelectorAll('[aria-label]')].some((el) => (el.getAttribute('aria-label') || '').startsWith('Change hole')) ? resolve(true) : Date.now() - start > 2000 ? resolve(false) : setTimeout(tick, 50); tick(); })`, awaitPromise: true }, session);
          const changeName = await read(`[...document.querySelectorAll('[aria-label]')].map((el) => el.getAttribute('aria-label')).find((label) => (label || '').startsWith('Change hole')) || ''`) as string;
          const change = await read(`(${HIT_SCRIPT}).probe(${JSON.stringify(changeName)})`) as { missing?: boolean; w: number; h: number; owner: string | null };
          const tee = await read(`(${HIT_SCRIPT}).probe('Change tee')`) as { owner: string | null };
          const prev = await read(`(${HIT_SCRIPT}).probe('Previous hole')`) as { owner: string | null };
          if (!changeName || change.missing || change.h < 56 || change.owner !== changeName) failures.push(`${course} ${size.width} Change ${changeName} ${JSON.stringify(change)}`);
          if (tee.owner !== 'Change tee') failures.push(`${course} ${size.width} Tee covered by ${tee.owner}`);
          if (prev.owner !== 'Previous hole') failures.push(`${course} ${size.width} Prev covered by ${prev.owner}`);
        }
      }
    } finally {
      cdp.close();
      child.kill();
      await new Promise((resolve) => server.close(() => resolve(undefined)));
    }
    expect(failures).toEqual([]);
  }, 90000);
});
