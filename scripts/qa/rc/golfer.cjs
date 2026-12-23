// Real UI, fresh storage, synthetic scores. site.cjs intercepts requests before they reach the network.
const { begin, page, flag, assert } = require('./site.cjs');
const fs = require('node:fs'),
  path = require('node:path');
const shots = path.join(__dirname, 'rounds', flag);
const sequence = async (b, width, course) => {
  const errors = [],
    p = await page(b, width, null, errors, true),
    folder = path.join(shots, course === 'High Cedars' ? 'cedars' : 'auburn', String(width));
  fs.mkdirSync(folder, { recursive: true });
  const save = async (name) => {
    await p.waitForTimeout(90);
    await p.screenshot({ path: path.join(folder, name + '.png') });
  };
  const shown = (t) => p.getByText(t, { exact: true }).last().waitFor({ state: 'visible' });
  const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('coopr.device.v1') || '{}'));
  try {
    const began = Date.now();
    await p.open('/');
    if (flag !== '1') {
      await shown('Your pocket caddie.');
      await save('welcome');
      await p.hit('Next');
      await save('range');
      await p.hit('No idea');
      await shown('Pick a course');
      assert.equal((await data()).bag.length, 14);
    } else {
      await shown('Play');
      assert(!(await p.text()).includes('First name'));
      await save('home');
      await p.locator('[aria-label="Play"]').first().click();
    }
    await shown('Pick a course');
    await save('courses');
    await p.hit('Play ' + course);
    const jokes = new Set();
    let minimum = Infinity;
    let firstTee;
    for (let n = 1; n <= 18; n++) {
      await shown('#' + n);
      await p.getByTestId('club-call').last().waitFor();
      if (n === 1) firstTee = Date.now() - began;
      await p.fit('hole ' + n);
      const text = await p.text();
      assert(
        !/Competition|devices prohibited|Advice for this round|Retry|Not linked|Up to 100|SQLite|NWS |Public shell|OpenGolfAPI/i.test(
          text,
        ),
      );
      const call = (await p.getByTestId('club-call').last().innerText()).trim();
      assert(call && call !== 'Set yards', text);
      const conf = await p.getByTestId('confidence').last().innerText();
      assert.match(conf, flag === '1' ? /measured (carry|total)/ : /estimated total/);
      const joke = await p.getByTestId('banter').last().innerText();
      assert(!jokes.has(joke), 'Repeated ' + joke);
      jokes.add(joke);
      const result = await p.evaluate(() => {
        const find = (k) =>
          [...document.querySelectorAll('[data-testid="' + k + '"]')].filter((x) => x.offsetWidth).pop();
        const rect = (x) => x.getBoundingClientRect(),
          issues = [];
        for (const k of ['yardage', 'hole-visual', 'club-call', 'confidence', 'dock', 'banter']) {
          const e = find(k),
            r = rect(e);
          if (
            !r.width ||
            !r.height ||
            r.top < 0 ||
            r.bottom > innerHeight + 1 ||
            r.left < 0 ||
            r.right > innerWidth + 1
          )
            issues.push(k);
          if ((k === 'yardage' || k === 'club-call') && parseFloat(getComputedStyle(e).fontSize) < 34)
            issues.push('small ' + k);
          if (k === 'banter' && r.height > 25) issues.push('wrapped joke');
        }
        for (const e of find('dock').querySelectorAll('[role=button]')) {
          const r = rect(e);
          if (r.width < 44 || r.height < 44 || r.top < (innerHeight * 2) / 3 || r.bottom > innerHeight + 1)
            issues.push(e.ariaLabel);
        }
        // Relative luminance of opaque, solid surfaces on the core hole screen.
        function luminance(color) {
          const [r, g, b] = color
            .match(/[0-9.]+/g)
            .slice(0, 3)
            .map((n) => Number(n) / 255)
            .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        }
        let minContrast = Infinity;
        for (const e of document.querySelectorAll('[dir=auto]')) {
          if (!e.offsetWidth || !e.textContent.trim() || e.closest('[aria-hidden=true]')) continue;
          if (e.scrollWidth > e.clientWidth + 1) issues.push('text width');
          const css = getComputedStyle(e);
          if (parseFloat(css.fontSize) < 17) issues.push('body size');
          let bg = e;
          while (bg && getComputedStyle(bg).backgroundColor === 'rgba(0, 0, 0, 0)') bg = bg.parentElement;
          if (!bg) continue;
          const a = luminance(css.color),
            b = luminance(getComputedStyle(bg).backgroundColor);
          const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          if (ratio < 4.5) issues.push('contrast ' + ratio);
          minContrast = Math.min(minContrast, ratio);
        }
        return {
          issues,
          minContrast,
          map: !!find('hole-visual').querySelector('svg'),
          photo: !!find('hole-visual').querySelector('img'),
        };
      });
      assert(Number.isFinite(result.minContrast));
      minimum = Math.min(result.minContrast, minimum);
      assert.deepEqual(result.issues, [], n + ' ' + JSON.stringify(result));
      assert(flag === '1' ? result.photo : result.map, 'visual ' + n + JSON.stringify(result));
      await save('hole-' + String(n).padStart(2, '0'));
      if (n === 1) {
        await p.hit('Notes');
        await p.getByLabel('Private hole note').fill('Aim at the center');
        await save('notes');
        await p.getByText('Save note', { exact: true }).last().click();
        await p.getByLabel('Private hole note').waitFor({ state: 'hidden' });
        await shown('#1');
        await save('note-saved');
      }
      if (n === 3) {
        await p.open('/');
        await shown('#3');
        assert.equal(await p.getByTestId('club-call').last().innerText(), call);
      }
      await p.hit('Score');
      if (n === 1) await save('score');
      await p.hit(n === 2 ? 'Birdie' : n === 4 ? 'Bogey' : 'Par');
      await p.locator('[aria-label="Score"]:visible').last().getByText(/✓/).waitFor();
      await p.hit(n === 18 ? 'Finish' : 'Next hole');
    }
    await shown('Preview share card');
    await save('recap');
    assert.match(await p.text(), /18 of 18 holes scored/);
    const archive = await data();
    const complete = (v) =>
      (Array.isArray(v) && v.length === 18 && v.every((r) => r?.par > 0 && r?.strokes > 0)) ||
      (!!v && typeof v === 'object' && Object.values(v).some(complete));
    assert(complete(archive), 'missing archive');
    await p.getByText('Preview share card', { exact: true }).last().click();
    const download = p.waitForEvent('download', { timeout: 12000 });
    await p.getByText('Download card', { exact: true }).last().click();
    const file = path.join(folder, 'share.png');
    await (await download).saveAs(file);
    assert.equal(fs.readFileSync(file).subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.deepEqual(errors, []);
    console.log(
      'PASS',
      flag,
      course,
      width,
      '18/18, archive, PNG, first tee ms',
      firstTee,
      'min contrast',
      minimum.toFixed(2),
    );
  } catch (error) {
    await save('error');
    console.error('FAIL', flag, width, course, error.message.slice(0, 360));
    process.exitCode = 1;
  } finally {
    await p.close();
  }
};
(async () => {
  const b = await begin();
  try {
    for (const course of ['High Cedars', 'Auburn'])
      await Promise.all([320, 390, 430].map((w) => sequence(b, w, course)));
  } finally {
    await b.close();
  }
})();
