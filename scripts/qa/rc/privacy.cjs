// All data stays on this machine. No phone permissions or live weather service.
const { begin, page, flag, assert } = require('./site.cjs');
const { holeLine, pointAlongLine, glanceGreenYards } = require('./green.cjs');
const fs = require('node:fs'),
  path = require('node:path');
const courses = [
  ['cedars', 'high-cedars-orting', '47.112254,-122.238951', 'KPLU'],
  ['auburn', 'auburn-golf-course', '47.3226,-122.2023', 'KSEA'],
];
async function run(b, [route, key, point, station]) {
  const errors = [],
    p = await page(b, 320, null, errors),
    requests = [];
  const fix = pointAlongLine(holeLine(key, 1), 0.6),
    expected = glanceGreenYards(key, 1, fix);
  const dir = path.resolve(__dirname, 'rounds', flag, route, '320');
  fs.mkdirSync(dir, { recursive: true });
  const save = async (name) => p.screenshot({ path: path.join(dir, name + '.png') });
  const wait = async (n) => p.waitForFunction((n) => window.active.size === n, n);
  await p.route('**/*', (r) => {
    const u = new URL(r.request().url());
    if (u.origin === 'https://coopr.test' && !u.pathname.startsWith('/v1/')) return r.fallback();
    requests.push(u);
    return r.abort();
  });
  await p.addInitScript(
    ({ fix }) => {
      const active = (window.active = new Set());
      let next = 0;
      Object.defineProperty(navigator, 'permissions', { value: { query: async () => ({ state: 'granted' }) } });
      Object.defineProperty(navigator, 'geolocation', {
        value: {
          watchPosition(cb) {
            const n = ++next;
            active.add(n);
            setTimeout(() => {
              if (active.has(n))
                cb({ timestamp: Date.now(), coords: { latitude: fix.lat, longitude: fix.lon, accuracy: 4 } });
            }, 60);
            return n;
          },
          clearWatch(n) {
            active.delete(n);
          },
        },
      });
      window.background = (hidden) => {
        for (const [key, value] of [
          ['hidden', hidden],
          ['visibilityState', hidden ? 'hidden' : 'visible'],
        ])
          Object.defineProperty(document, key, { value, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      };
    },
    { fix },
  );
  try {
    await p.open('/');
    await p.hit('Play');
    await p.hit(route === 'cedars' ? 'Play High Cedars' : 'Play Auburn');
    await p.getByTestId('club-call').last().waitFor();
    await p.hit('More');
    await p.waitForTimeout(230);
    assert(!/Retry|Not linked|Unavailable/.test(await p.text()));
    assert.equal(await p.evaluate(() => window.active.size), 0);
    await p.hit('Use GPS');
    await wait(1);
    await p.getByText('Front', { exact: true }).last().waitFor();
    const values = await p.getByTestId('yardage').last().innerText();
    for (const v of [expected.front, expected.center, expected.back]) assert(values.includes(String(v)), values);
    assert.notEqual(await p.getByTestId('club-call').last().innerText(), 'Set yards');
    await p.fit('GPS');
    await save('gps');
    await p.evaluate(() => window.background(true));
    await wait(0);
    const count = requests.length;
    await p.waitForTimeout(130);
    assert.equal(requests.length, count);
    await p.evaluate(() => window.background(false));
    await wait(1);
    await p.getByText('Front', { exact: true }).last().waitFor();
    await p.hit('Exit');
    await p.hit('Leave round');
    await wait(0);
    await p
      .getByText(/Resume hole 1 at/)
      .last()
      .waitFor();
    await p.waitForTimeout(150);
    await wait(0);
    await save('resume');
    assert(requests.length > 0);
    for (const u of requests) {
      const fixed =
        u.pathname === '/v1/weather' && u.search === '?lat=' + point.split(',')[0] + '&lon=' + point.split(',')[1];
      const nws = u.href === 'https://api.weather.gov/stations/' + station + '/observations/latest';
      assert(fixed || nws, 'Unexpected network request to ' + u.hostname + u.pathname);
    }
    assert.deepEqual(errors, []);
    console.log(
      'PASS',
      flag,
      route,
      'opt-in, green distances, background, resume, exit, fixed weather only',
      requests.length,
    );
  } catch (e) {
    console.error(
      'FAIL',
      route,
      (await p.text()).slice(-270),
      requests.map((u) => u.hostname + u.pathname),
      e.message.slice(0, 420),
    );
    process.exitCode = 1;
  } finally {
    await p.close();
  }
}
// Hold the first transport open. A blurred round must abort it without starting a fallback.
async function cancelInFlight(b, route) {
  const errors = [],
    p = await page(b, 390, null, errors);
  try {
    await p.addInitScript(() => {
      const original = window.fetch.bind(window);
      window.inFlight = { started: 0, cancelled: 0 };
      window.fetch = (input, opts) => {
        const url = new URL(input.url || input, location.href);
        if (url.pathname !== '/v1/weather' && url.hostname !== 'api.weather.gov') return original(input, opts);
        window.inFlight.started++;
        return new Promise((_, reject) => {
          const signal = opts?.signal || input.signal;
          signal.addEventListener(
            'abort',
            () => {
              window.inFlight.cancelled++;
              reject(new DOMException('Cancelled', 'AbortError'));
            },
            { once: true },
          );
        });
      };
    });
    await p.open('/' + route + '/play');
    await p.waitForFunction(() => window.inFlight.started === 1);
    await p.hit('Exit');
    await p.hit('Leave round');
    await p
      .getByText(/Resume hole 1 at/)
      .last()
      .waitFor();
    await p.waitForFunction(() => window.inFlight.cancelled === 1);
    await p.waitForTimeout(300);
    assert.deepEqual(await p.evaluate(() => window.inFlight), { started: 1, cancelled: 1 });
    assert.deepEqual(errors, []);
    console.log('PASS', flag, route, 'exit cancels pending weather with no fallback');
  } finally {
    await p.close();
  }
}

(async () => {
  const b = await begin();
  try {
    for (const c of courses) {
      await run(b, c);
      await cancelInFlight(b, c[0]);
    }
  } finally {
    await b.close();
  }
})();
