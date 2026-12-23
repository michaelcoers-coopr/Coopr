// Local, deny-by-default route interception. Never allow a real request through.
const {
  chromium
} = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const origin = 'http://127.0.0.1:9897';
const courses = {
  cedars: {
    slot: 'highCedarsOpen',
    point: '47.112254,-122.238951',
    station: 'KPLU'
  },
  auburn: {
    slot: 'auburnOpen',
    point: '47.3226,-122.2023',
    station: 'KSEA'
  }
};
const restricted = ['distance_only', 'devices_prohibited'];
const [target, ...flags] = process.argv.slice(2);
assert(['control', 'candidate'].includes(target) && flags.length && flags.every(v => ['unset', '0', '1'].includes(v)));
const control = target === 'control';
async function run(browser, flag, route, scenario) {
  const root = path.resolve(__dirname, control ? '../review' : 'web', 'web-' + flag);
  const {
    slot,
    point,
    station
  } = courses[route];
  assert(fs.existsSync(path.join(root, route, 'play.html')));
  const p = await browser.newPage({
    viewport: {
      width: 390,
      height: 844
    },
    hasTouch: true,
    reducedMotion: 'reduce',
    serviceWorkers: 'block'
  });
  p.setDefaultTimeout(12000);
  const log = {
    target,
    flag,
    route,
    scenario,
    attempts: [],
    unexpected: [],
    errors: []
  };
  const mode = restricted.includes(scenario) ? scenario : 'practice';
  const host = 'course:' + point,
    nws = 'station:' + station;
  const attempts = log.attempts;
  let retry = false;
  try {
    p.on('pageerror', e => log.errors.push(e.name));
    await p.route('**/*', async r => {
      const u = new URL(r.request().url());
      if (u.origin === origin && u.pathname === '/v1/weather') {
        const fixed = u.search === '?lat=' + point.split(',')[0] + '&lon=' + point.split(',')[1];
        attempts.push(fixed && r.request().method() === 'GET' ? host : 'unexpected-location-or-method');
        if (control || restricted.includes(scenario) || scenario === 'fallback' || scenario === 'retry' && !retry) return r.abort();
        return r.fulfill({
          json: {
            available: true,
            windMph: 8,
            windFromDeg: 45,
            temperatureF: 61,
            observedAt: Date.now(),
            attribution: {
              name: 'Apple Weather',
              legalUrl: 'https://weatherkit.apple.com/legal-attribution.html'
            }
          }
        });
      }
      if (u.href === 'https://api.weather.gov/stations/' + station + '/observations/latest' && r.request().method() === 'GET') {
        attempts.push(nws);
        if (scenario !== 'fallback') return r.abort();
        return r.fulfill({
          headers: {
            'access-control-allow-origin': origin
          },
          json: {
            properties: {
              timestamp: new Date().toISOString(),
              station: 'https://api.weather.gov/stations/' + station,
              temperature: {
                unitCode: 'wmoUnit:degC',
                value: 10
              },
              windSpeed: {
                unitCode: 'wmoUnit:km_h-1',
                value: 16
              },
              windDirection: {
                unitCode: 'wmoUnit:degree_(angle)',
                value: 315
              }
            }
          }
        });
      }
      if (u.origin !== origin || u.pathname.startsWith('/v1/')) {
        log.unexpected.push([u.hostname, u.pathname]);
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
    await p.clock.install();
    await p.addInitScript(({
      slot,
      mode,
      scenario
    }) => {
      const open = {
        hole: 1,
        tee: 'white',
        id: 'synthetic-round',
        strokes: Array(18).fill(null)
      };
      if (scenario !== 'prompt') open.advicePolicy = {
        mode,
        competitive: mode !== 'practice',
        confirmed: true
      };
      localStorage.setItem('coopr.device.v1', JSON.stringify({
        version: 1,
        settings: {
          onboarded: true,
          voice: 'chirpy',
          handsFree: false,
          callouts: false
        },
        [slot]: open
      }));
      window.geoCalls = 0;
      Object.defineProperty(navigator, 'geolocation', {
        value: {
          getCurrentPosition() {
            window.geoCalls++;
          },
          watchPosition() {
            return ++window.geoCalls;
          },
          clearWatch() {}
        }
      });
      window.hideForQA = hidden => {
        for (const [key, value] of [['hidden', hidden], ['visibilityState', hidden ? 'hidden' : 'visible']]) Object.defineProperty(document, key, {
          value,
          configurable: true
        });
        document.dispatchEvent(new Event('visibilitychange'));
      };
    }, {
      slot,
      mode,
      scenario
    });
    const visible = async label => p.getByLabel(label, {
      exact: true
    }).first().waitFor({
      state: 'visible'
    });
    const click = async label => p.getByLabel(label, {
      exact: true
    }).first().click();
    const cycle = async () => {
      const n = attempts.length;
      await p.evaluate(() => hideForQA(true));
      await p.waitForTimeout(120);
      await p.clock.fastForward(301000);
      await p.waitForTimeout(160);
      assert.equal(attempts.length, n, 'request in background');
      await p.evaluate(() => hideForQA(false));
      await p.waitForTimeout(300);
    };
    const quiet = async () => {
      const n = attempts.length;
      await cycle();
      await p.clock.fastForward(301000);
      await p.waitForTimeout(350);
      assert.equal(attempts.length, n, 'request after restriction');
      assert.equal(await p.getByLabel('Plan shot', {
        exact: true
      }).count(), 0);
      assert.equal(await p.locator('[aria-label^="Apple Weather,"],[aria-label^="NWS "]').count(), 0);
    };
    await p.goto(origin + '/' + route + '/play');
    await p.getByLabel('Score', {
      exact: true
    }).first().waitFor({
      state: 'attached'
    });
    await p.waitForTimeout(650);
    if (control) {
      assert.deepEqual(attempts, [host, nws]);
      log.result = 'REPRODUCED';
    } else if (restricted.includes(scenario)) {
      assert.deepEqual(attempts, []);
      await quiet();
      assert.deepEqual(attempts, []);
    } else {
      if (scenario === 'prompt') {
        await visible('Practice · full caddie');
        assert.deepEqual(attempts, []);
        await click('Practice · full caddie');
      }
      if (scenario === 'retry') {
        await visible('Weather, Retry');
        assert.deepEqual(attempts, [host, nws]);
        retry = true;
        await click('Weather, Retry');
      }
      const label = scenario === 'fallback' ? 'NWS ' + station + ', 50° · 10 mph NW' : 'Apple Weather, 61° · 8 mph NE';
      await visible(label);
      await visible('Plan shot');
      log.display = label;
      assert.deepEqual(attempts, scenario === 'fallback' ? [host, nws] : scenario === 'retry' ? [host, nws, host] : [host]);
      if (scenario === 'hosted' || scenario === 'fallback') {
        const count = attempts.length;
        await cycle();
        await visible(label);
        assert.deepEqual(attempts.slice(count), scenario === 'fallback' ? [host, nws] : [host]);
        await click('Notes');
        await click('Round advice rules');
        const next = scenario === 'hosted' ? 'distance_only' : 'devices_prohibited';
        const before = attempts.length;
        await click(next === 'distance_only' ? 'Competition · distance only' : 'Committee prohibits distance devices');
        await p.waitForFunction(({
          slot,
          next
        }) => JSON.parse(localStorage.getItem('coopr.device.v1'))[slot].advicePolicy.mode === next, {
          slot,
          next
        });
        await quiet();
        assert.equal(attempts.length, before);
        log.switched = next;
        log.postSwitchAttempts = attempts.length - before;
      }
    }
    log.geolocationCalls = await p.evaluate(() => window.geoCalls);
    assert.equal(log.geolocationCalls, 0);
    assert.deepEqual(log.unexpected, []);
    assert.deepEqual(log.errors, []);
    log.result = control ? 'REPRODUCED' : 'PASS';
  } catch (err) {
    log.result = 'FAIL';
    log.failure = err.message.slice(0, 240);
    log.labels = await p.locator('[aria-label]').evaluateAll(els => els.map(e => e.getAttribute('aria-label')).filter(s => /Weather|NWS|ules|ompetition|rohibits/.test(s)).slice(0, 8)).catch(() => []);
    process.exitCode = 1;
  } finally {
    console.log(JSON.stringify(log));
    await p.close();
  }
}
(async () => {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND']
  });
  try {
    console.log(JSON.stringify({
      chrome: browser.version(),
      node: process.version,
      target,
      flags
    }));
    for (const f of flags) for (const course of Object.keys(courses)) for (const scenario of control ? restricted : [...restricted, 'hosted', 'fallback', 'retry', 'prompt']) await run(browser, f, course, scenario);
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e.message.slice(0, 200));
  process.exitCode = 1;
});
