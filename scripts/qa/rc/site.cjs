const {
  chromium
} = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const path = require('node:path'),
  fs = require('node:fs'),
  assert = require('node:assert/strict');
const origin = 'https://coopr.test';
process.env.COOPR_BROWSER_ORIGINS = origin;
const {
    serveEvent
  } = require('./serve.cjs'),
  {
    createEventStore
  } = require('./store.cjs');
const flag = process.argv[2] || '0',
  root = path.resolve(__dirname, 'web/web-' + flag);
const begin = async () => chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--disable-background-networking']
});
async function page(browser, width, store, errors, fresh=false) {
  const p = await browser.newPage({
    viewport: {
      width,
      height: width === 320 ? 568 : width === 390 ? 844 : width === 430 ? 932 : 1080
    },
    hasTouch: true,
    reducedMotion: 'reduce',
    serviceWorkers: 'block'
  });
  p.setDefaultTimeout(6500);
  p.on('pageerror', e => {
    errors.push(e.message.slice(0, 120));
    console.log('page error', e.message.slice(0, 120));
  });
  if(!fresh)await p.addInitScript(() => {
    if (!localStorage.getItem('coopr.device.v1')) localStorage.setItem('coopr.device.v1', JSON.stringify({
      version: 1,
      settings: {
        onboarded: true,
        handsFree: false,
        callouts: false,
        displayName: 'Test golfer'
      }
    }));
  });
  await p.route('**/*', async r => {
    const req = r.request(),
      u = new URL(req.url());
    if (u.origin !== origin) return r.abort();
    if (u.pathname.startsWith('/v1/events') && store) {
      if (p.offline) return r.abort();
      const reply = await serveEvent(new Request(req.url(), {
        method: req.method(),
        headers: {
          ...req.headers(),
          origin
        },
        body: req.postData() || undefined
      }), store);
      return r.fulfill({
        status: reply.status,
        headers: Object.fromEntries(reply.headers),
        body: await reply.text()
      });
    }
    if (u.pathname.startsWith('/v1/')) return r.abort();
    const file = path.resolve(root, '.' + decodeURIComponent(u.pathname).replace(/^\/event\/[A-Z0-9]{6}(?=\/|$)/, '/event/[code]'));
    if (!file.startsWith(root + '/') && file !== root) return r.abort();
    const hit = [file, file + '.html', file + '/index.html'].find(f => fs.existsSync(f) && fs.statSync(f).isFile());
    return hit ? r.fulfill({
      path: hit
    }) : r.abort();
  });
  p.open = async route => p.goto(origin + route, {
    waitUntil: 'domcontentloaded'
  });
  p.hit = async label => p.locator('[aria-label="' + label + '"]:visible').last().click();
  p.text = async () => p.locator('body').innerText();
  p.fit = async stage => {
    const extra = await p.evaluate(() => [...document.querySelectorAll('[role="button"],input')].filter(e => {
      const r = e.getBoundingClientRect();
      return r.width > 1 && r.left < innerWidth && r.right > 0 && (r.left < -2 || r.right > innerWidth + 2);
    }).map(e => e.getAttribute('aria-label')));
    assert.deepEqual(extra, [], stage + ' overflow ' + extra.join(','));
  };
  return p;
}
module.exports = {
  begin,
  page,
  createEventStore,
  assert,
  flag
};
