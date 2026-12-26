// Use a separate throwaway device. Keep the clean 18-hole screenshots independent of edits.
const { begin, page, flag, assert } = require('./site.cjs');
const fs = require('node:fs'),
  path = require('node:path');
async function run(b, width) {
  const errors = [],
    p = await page(b, width, null, errors, true);
  const dir = path.join(__dirname, 'rounds', flag, 'tools', String(width));
  fs.mkdirSync(dir, { recursive: true });
  const save = async (name) => {
    await p.waitForTimeout(name === 'plan' ? 550 : 120);
    await p.screenshot({ path: path.join(dir, name + '.png') });
  };
  const text = (s) => p.getByText(s, { exact: true }).last();
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem('coopr.device.v1')));
  const call = () => p.getByTestId('club-call').last().innerText();
  const tap = async (s) => text(s).click();
  try {
    await p.open('/');
    if (flag !== '1') {
      await p.hit('Next');
      await p.hit('230–260');
      await text('Pick a course').waitFor();
      await p.open('/');
    }
    await text('Play').waitFor();
    await save('home');
    await p.hit('Bag');
    await text('My bag').waitFor();
    await text('14 / 14 in play').waitFor();
    await save('bag');
    await p.fit('bag');
    if (flag !== '1') {
      await p.getByLabel('Driver yards', { exact: true }).first().fill('254');
      await p.hit('Driver total');
      await p.hit('Save yards');
      await text('entered total').waitFor();
      await p.hit('Driver in play');
      await text('13 / 14 in play').waitFor();
      await p.hit('Driver in play');
      await text('14 / 14 in play').waitFor();
    } else assert((await p.text()).includes('No data'));
    await p.hit('Me');
    await p.hit('Straight');
    await p.hit('Play tab');
    await p.hit('Play');
    await p.hit('Play High Cedars');
    await text('#1').waitFor();
    assert.equal(await p.getByTestId('banter').count(), 0);
    if (flag !== '1') assert.match(await p.getByTestId('confidence').last().innerText(), /254 yd · entered total/);
    const first = await call();
    await p.hit('More');
    await save('more');
    await p.hit('Roast');
    await p.hit('Done');
    await p.getByTestId('banter').last().waitFor();
    assert.equal(await call(), first);
    await p.open('/');
    await text('#1').waitFor();
    assert.equal((await read()).settings.tone, 'Roast');
    assert.equal(await call(), first);
    await p.hit('More');
    await p.hit('Plan shot');
    await p.hit('Zoom in');
    await p.hit('Fit');
    await save('plan');
    await p.hit('Done');
    await p.hit('Club advice');
    await p.getByLabel('Current shot distance').fill('137');
    await p.hit('Done');
    await text('137').waitFor();
    assert.notEqual(await call(), 'Set yards');
    await p.hit('Club advice');
    await tap('Log a measured carry');
    await p
      .getByText(/^I used /)
      .last()
      .click();
    await p.getByLabel('Actual carry in yards').fill('133');
    const button = text('Save carry');
    await button.scrollIntoViewIfNeeded();
    await save('carry');
    assert(
      await button.evaluate((e) => {
        const r = e.getBoundingClientRect();
        return (
          r.top > 0 &&
          r.bottom < innerHeight &&
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('[role=button]') ===
            e.closest('[role=button]')
        );
      }),
    );
    await button.click();
    await p
      .getByText(/133 yd carry recorded/)
      .last()
      .waitFor();
    await p.hit('Done');
    await p.hit('Next hole');
    await text('#2').waitFor();
    assert.match(await p.text(), /Card yardage/);
    await p.hit('Notes');
    await p.getByLabel('Private hole note').fill('Private fixture note');
    await tap('Save note');
    await p.getByLabel('Private hole note').waitFor({ state: 'hidden' });
    await text('#2').waitFor();
    await p.hit('Notes');
    assert.equal(await p.getByLabel('Private hole note').inputValue(), 'Private fixture note');
    await p.getByLabel('Private hole note').fill('Discard this change');
    await p.hit('Discard edits');
    await p.getByLabel('Private hole note').waitFor({ state: 'hidden' });
    await p.open('/');
    await text('#2').waitFor();
    await p.hit('Notes');
    assert.equal(await p.getByLabel('Private hole note').inputValue(), 'Private fixture note');
    assert.deepEqual(errors, []);
    console.log('PASS', flag, width, 'bag, tone, two-tap Home, plan, manual, save carry, note round trip');
  } catch (e) {
    await save('error');
    console.error('FAIL', flag, width, e.message.slice(0, 300));
    process.exitCode = 1;
  } finally {
    await p.close();
  }
}
(async () => {
  const b = await begin();
  try {
    await Promise.all([320, 390, 430].map((w) => run(b, w)));
  } finally {
    await b.close();
  }
})();
