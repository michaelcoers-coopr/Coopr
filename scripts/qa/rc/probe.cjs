const {
  chromium
} = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const fs = require('fs'),
  path = require('path'),
  assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--disable-background-networking']
  });
  try {
    const base = 'http://127.0.0.1:9897',
      phase = process.argv[2];
    for (const f of process.argv.slice(3)) for (const mode of ['practice', 'distance_only', 'devices_prohibited']) {
      const root = phase === 'prior' ? path.resolve(process.env.Q, '../all' + f) : path.resolve(phase, 'web-' + f),
        p = await browser.newPage({
          viewport: {
            width: 390,
            height: 844
          },
          hasTouch: true,
          reducedMotion: 'reduce'
        });
      p.setDefaultTimeout(5000);
      const events = [];
      try {
        await p.route('**/*', async r => {
          const u = new URL(r.request().url());
          if (u.origin !== base || u.pathname === '/v1/weather') {
            events.push([u.hostname, u.pathname, u.searchParams.get('latitude')?.startsWith('47.12345') ? 'synthetic fix' : 'other']);
            return r.abort();
          }
          const file = path.resolve(root, '.' + decodeURIComponent(u.pathname));
          if (!file.startsWith(root + '/') && file !== root) return r.abort();
          const hit = [file, file + '.html', file + '/index.html'].find(f => fs.existsSync(f) && fs.statSync(f).isFile());
          if (hit) return r.fulfill({
            path: hit
          });
          return r.abort();
        });
        await p.addInitScript(({
          mode
        }) => {
          const open = {
            hole: 1,
            tee: 'white',
            id: 'practice-demo',
            strokes: Array(18).fill(null),
            advicePolicy: {
              mode,
              competitive: mode !== 'practice',
              confirmed: true
            }
          };
          localStorage.setItem('coopr.device.v1', JSON.stringify({
            version: 1,
            settings: {
              onboarded: true,
              voice: 'chirpy',
              handsFree: false,
              callouts: false
            },
            highCedarsOpen: open
          }));
          window.g = {
            next: 0,
            active: new Set()
          };
          Object.defineProperty(navigator, 'permissions', {
            value: {
              query: async () => ({
                state: 'granted'
              })
            }
          });
          Object.defineProperty(navigator, 'geolocation', {
            value: {
              watchPosition(cb) {
                const n = ++g.next;
                g.active.add(n);
                setTimeout(() => {
                  if (g.active.has(n)) cb({
                    timestamp: Date.now(),
                    coords: {
                      latitude: 47.123456,
                      longitude: -122.234567,
                      accuracy: 4
                    }
                  });
                }, 80);
                return n;
              },
              clearWatch(id) {
                g.active.delete(id);
              }
            }
          });
          window.hideGPS = hidden => {
            for (const [key, value] of [['hidden', hidden], ['visibilityState', hidden ? 'hidden' : 'visible']]) Object.defineProperty(document, key, {
              value,
              configurable: true
            });
            document.dispatchEvent(new Event('visibilitychange'));
          };
        }, {
          mode
        });
        await p.goto(base + '/play');
        await p.getByLabel('Home', {
          exact: true
        }).first().waitFor({
          state: 'attached'
        });
        await p.waitForTimeout(700);
        const n = () => p.evaluate(() => g.active.size);
        let first = await n(),
          pre = events.length;
        await p.evaluate(() => hideGPS(true));
        await p.waitForTimeout(200);
        let hidden = await n(),
          during = events.length;
        await p.evaluate(() => hideGPS(false));
        await p.waitForTimeout(550);
        let resumed = await n(),
          beforeHome = events.length;
        await p.getByLabel('Home', {
          exact: true
        }).first().click();
        await p.waitForURL(base + '/');
        await p.waitForTimeout(850);
        let home = await n();
        const allowed = mode === 'devices_prohibited' ? 0 : 1;
        console.log(f, mode, {
          first,
          hidden,
          resumed,
          home,
          weather: events
        });
        assert.deepEqual([first, hidden, resumed, home], [allowed, 0, allowed, 0]);
        assert.equal(pre, during);
        for (const [host, url, which] of events.slice(beforeHome)) {
          assert.equal(mode, 'practice');
          assert.equal(which, 'other');
          assert(host === '127.0.0.1' && url === '/v1/weather' || host === 'api.weather.gov' && url === '/stations/KPLU/observations/latest');
        }
        if (mode !== 'practice') assert.equal(events.length, 0);else for (const list of [events.slice(0, pre), events.slice(during)]) {
          for (const endpoint of ['forecast', 'elevation']) assert(list.some(([host, url, which]) => host.endsWith('.open-meteo.com') && url.endsWith('/' + endpoint) && which === 'synthetic fix'), endpoint);
        }
        console.log('PASS', f, mode);
      } catch (e) {
        console.log('FAIL', f, mode, e.message.slice(0, 200));
        process.exitCode = 1;
      } finally {
        await p.close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.log(e.message.slice(0, 180));
  process.exitCode = 1;
});
