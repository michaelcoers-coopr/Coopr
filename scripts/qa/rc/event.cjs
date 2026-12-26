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
    for (const width of [320, 390, 430]) for (const course of ['Auburn Golf Course', 'High Cedars']) {
      const store = createEventStore(),
        p = await page(b, width, store, errors);
      let board, tv;
      try {
        await p.open('/event');
        await p.hit('Create an event');
        await p.hit(course);
        const fill = (label, v) => p.locator('[aria-label="' + label + '"]').last().fill(v);
        await fill('Event name', 'Panthers Golf Classic');
        await fill('Charity name', 'Test Charity');
        await fill('Group 1 name', 'Eagles');
        await fill('Scorer in group 1', 'Alex');
        await p.hit('Add a group');
        await fill('Group 2 name', 'Birdies');
        await fill('Scorer in group 2', 'Sam');
        await p.fit('new');
        await p.hit('Create event');
        await p.locator('[aria-label^="Join code "]').last().waitFor();
        const code = store.snapshot()[0].code,
          view = () => store.publicView(code),
          row = () => view().rows.find(r => r.name === 'Birdies');
        assert.equal(view().courseName, course);
        assert.equal(row().startingHole, 2);
        await p.fit('manage');
        await p.hit('Open the board');
        await p.hit('Join this event');
        await p.hit('Birdies');
        await p.hit('Be the scorer');
        const save = n => 'Save ' + view().pars[n - 1] + ' on hole ' + n;
        const wait = n => p.locator('[aria-label="' + save(n) + '"]').waitFor();
        await wait(2);
        await p.fit('round');
        assert.match(await p.text(), /Tee plan · white card yardage/);
        await p.screenshot({
          path: __dirname + '/card-' + width + '.png'
        });
        for (let i = 0; i < 5; i++) {
          await p.hit('Mulligan · ' + i + '/4');
          if (i < 4) await p.locator('[aria-label="Mulligan · ' + (i + 1) + '/4"]').waitFor();
        }
        await p.getByText('This team has used its 4 mulligans.', {
          exact: true
        }).waitFor();
        assert.equal(row().mulligansUsed, 4);
        p.offline = true;
        await p.hit(save(2));
        await wait(3);
        await p.hit(save(3));
        await wait(4);
        await p.reload({
          waitUntil: 'domcontentloaded'
        });
        await wait(4);
        assert.equal(row().thru, 0);
        p.offline = false;
        await p.hit(save(4));
        await wait(5);
        await p.waitForFunction(() => localStorage.getItem('coopr.event.outbox.v1') === '[]');
        assert.equal(row().thru, 3);
        board = await page(b, width, store, errors);
        tv = await page(b, 1920, store, errors);
        await board.open('/event/' + code);
        await tv.open('/event/' + code + '/tv');
        for (const screen of [board, tv]) {
          await screen.getByText(/Thru 3/).filter({
            visible: true
          }).first().waitFor();
          await screen.fit('board');
        }
        await board.hit('Join this event');
        await board.hit('Birdies');
        await board.hit('Watch this team');
        await board.getByText(/can post scores/).first().waitFor();
        assert.equal(await board.locator('[aria-label^="Save "]').count(), 0);
        await board.hit('Leaderboard');
        for (const n of [...Array.from({
          length: 14
        }, (_, i) => i + 5), 1]) {
          await wait(n);
          await p.hit(save(n));
          await p.waitForFunction(() => localStorage.getItem('coopr.event.outbox.v1') === '[]');
        }
        await p.getByText(/Card complete/).first().waitFor();
        assert.equal(row().thru, 18);
        assert.equal(row().toPar, 0);
        for (const screen of [board, tv]) await screen.getByText(/Thru 18/).filter({
          visible: true
        }).first().waitFor({
          timeout: 12000
        });
        await p.hit('Cart glance');
        await p.getByText('FINISHED', {
          exact: true
        }).first().waitFor();
        await p.fit('cart');
        assert.deepEqual(errors, []);
        console.log('PASS', flag, width, course, '2 groups, shotgun 2-18-1, 4/4 + denied, offline 2 + reload, sync, viewer, TV, board, cart', row().gross);
      } catch (e) {
        console.log('failed', width, course, p.url(), (await p.text()).slice(-370), board && (await board.text()).slice(-140), tv && (await tv.text()).slice(0, 120));
        await p.screenshot({
          path: __dirname + '/issue.png'
        });
        throw e;
      } finally {
        await Promise.all([p, board, tv].filter(Boolean).map(s => s.close()));
      }
    }
  } finally {
    await b.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
