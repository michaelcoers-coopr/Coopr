const {
  begin,
  page,
  assert,
  createEventStore,
  flag
} = require('./site.cjs');
(async () => {
  const b = await begin(),
    errors = [];
  try {
    for (const width of [320, 390, 430]) {
      const store = createEventStore(),
        p = await page(b, width, store, errors);
      try {
        await p.open('/event/new');
        await p.hit('High Cedars');
        await p.hit('Stroke play');
        const field = label => p.locator('[aria-label="' + label + '"]:visible').last();
        const fill = (label, v) => field(label).fill(v);
        await fill('Event name', 'Charity Stroke Play');
        await fill('Charity name', 'Test Charity');
        await fill('Group 1 name', 'Eagles');
        await fill('Scorer in group 1', 'Alex');
        await p.hit('Add a player to group 1');
        await fill('Player in group 1', 'Sam');
        await p.hit('Create event');
        await p.locator('[aria-label^="Join code "]:visible').last().waitFor();
        const code = store.snapshot()[0].code,
          view = () => store.publicView(code);
        await fill('Starting holes', 'Eagles, 10');
        await p.hit('Save starting holes');
        await p.waitForTimeout(300);
        assert.equal(view().groups[0].startingHole, 10);
        await fill('Longest drive holes', '7');
        await p.hit('Save the card');
        await p.waitForTimeout(300);
        assert.deepEqual(view().contests.longestDrive, [7]);
        await p.hit('Check-in desk');
        await p.hit('Check in');
        await field('Undo check-in').waitFor();
        await p.fit('check-in');
        assert(view().groups[0].checkedIn);
        await p.open('/event/awards?code=' + code);
        await fill('Contest winner', 'Sam');
        await p.hit('Save longest drive 7');
        await p.waitForTimeout(300);
        await p.hit('Lock results');
        await field('Unlock results').waitFor();
        assert(view().contestsLocked);
        await p.open('/event/join?code=' + code);
        await p.hit('Be the scorer');
        for (const player of ['Test golfer', 'Sam']) {
          await p.hit(player);
          const par = view().pars[9];
          if (player === 'Sam') await p.hit('Add stroke');
          await p.hit('Save ' + (par + (player === 'Sam' ? 1 : 0)) + ' on hole 10');
          await p.waitForFunction(() => localStorage.getItem('coopr.event.outbox.v1') === '[]');
        }
        assert.deepEqual(view().rows.map(r => r.toPar), [0, 1]);
        assert.deepEqual(errors, []);
        console.log('PASS', flag, width, 'manual start 10, check-in, awards lock, stroke 2 individual cards');
      } catch (e) {
        console.log(width, (await p.text()).slice(-220));
        throw e;
      } finally {
        await p.close();
      }
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
