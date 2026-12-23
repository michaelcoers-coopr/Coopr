const {
  begin,
  page,
  assert,
  flag
} = require('./site.cjs');
(async () => {
  const b = await begin(),
    errors = [];
  try {
    for (const width of [320, 390, 430]) for (const course of ['cedars', 'auburn']) {
      const p = await page(b, width, null, errors);
      try {
        await p.open('/' + course + '/play');
        await p.hit('Practice · full caddie');
        for (let n = 1; n <= 18; n++) {
          await p.locator('[aria-label="Change tee"]').filter({
            hasText: 'HOLE ' + String(n).padStart(2, '0')
          }).waitFor();
          await p.hit('Score');
          await p.hit('Par');
          await p.hit(n === 18 ? 'Finish' : 'Next hole');
        }
        await p.waitForFunction(() => !document.querySelector('[aria-label="Score"]'));
        const capture = await p.evaluate(() => JSON.parse(localStorage.getItem('coopr.device.v1')));
        const arrays = [];
        function walk(v) {
          if (!v || typeof v !== 'object') return;
          if (Array.isArray(v) && v.length === 18 && v.every(h => h && h.strokes === h.par && h.par > 0)) arrays.push(v);else Object.values(v).forEach(walk);
        }
        walk(capture);
        assert(arrays.length > 0, 'no complete 18-hole archive in ' + Object.keys(capture));
        console.log('PASS', flag, width, course, '18/18', arrays[0].reduce((s, h) => s + h.strokes, 0));
      } catch (e) {
        console.log((await p.text()).slice(0, 240));
        throw e;
      } finally {
        await p.close();
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
