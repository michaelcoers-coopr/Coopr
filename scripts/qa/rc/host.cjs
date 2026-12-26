const path = require('node:path'),
  fs = require('node:fs'),
  assert = require('node:assert/strict');
delete process.env.DATABASE_URL;
process.env.COOPR_EVENT_STORE = path.join(__dirname, 'fixture-' + process.pid + '.json');
const origin = process.env.COOPR_BROWSER_ORIGINS = 'https://event.test';
const dir = path.join(__dirname, 'local-web-server/server/_expo/functions/v1/');
global.fetch = async () => {
  throw Error('Network blocked');
};
async function api(method, code, action, body, guest) {
  const file = dir + 'events' + (code ? '/[code]' : '') + (action ? '/' + action : '') + '+api.js';
  const url = origin + '/v1/events' + (code ? '/' + code : '') + (action ? '/' + action : '');
  const headers = {
    origin,
    'content-type': 'application/json'
  };
  if (guest) headers['x-coopr-guest'] = guest;
  const r = await require(file)[method](new Request(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  }));
  if (!r.ok) throw Error(method + ' ' + action + ' failed with ' + r.status);
  return r.json();
}
(async () => {
  const input = {
    name: 'Panthers Golf Classic',
    charityName: 'Test',
    date: '2027-05-23',
    format: 'scramble',
    startStyle: 'shotgun',
    groups: [{
      name: 'Test group',
      players: [{
        name: 'Test',
        role: 'scorer'
      }]
    }]
  };
  const {
    event: {
      code
    }
  } = await api('POST', '', '', input);
  const read = async () => (await api('GET', code, '')).event.rows[0].thru;
  assert.equal(await read(), 0);
  const {
    token,
    groupId,
    playerId
  } = await api('POST', code, 'join', {
    groupId: (await api('GET', code, '')).event.groups[0].id,
    playerId: (await api('GET', code, '')).event.groups[0].players[0].id
  });
  for (let n = 1; n <= 18; n++) {
    await api('POST', code, 'score', {
      hole: n,
      groupId,
      playerId,
      clientSeq: n,
      strokes: 4,
      idempotencyKey: 'local-probe-' + n
    }, token);
    assert.equal(await read(), n);
  }
  console.log('PASS exported handlers 18/18, board read after every POST');
})().catch(e => {
  console.log(e.message.slice(0, 130));
  process.exitCode = 1;
}).finally(() => fs.rmSync(process.env.COOPR_EVENT_STORE, {
  force: true
}));
