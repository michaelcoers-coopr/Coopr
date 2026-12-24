// Read private sentinels only from the existing fixture. Never emit their contents.
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict'),
  crypto = require('node:crypto');
const root = path.resolve(__dirname, '../../..');
function files(dir) {
  return fs
    .readdirSync(dir, { recursive: true })
    .map((n) => path.join(dir, n))
    .filter((f) => fs.statSync(f).isFile());
}
const hash = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const privatePhotos = files(path.join(root, 'apps/mobile/assets/aerials')).filter((f) => /\.(webp|jpg)$/i.test(f));
const raw = fs.readFileSync(path.join(root, 'packages/seed/fixtures/founder-raw-data.md'), 'utf8');
const sentinels = [
  ...new Set(
    raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 22 && /[A-Za-z]/.test(l) && !l.startsWith('---')),
  ),
];
assert(sentinels.length > 10);
for (const flag of ['unset', '0', '1']) {
  const list = files(path.resolve(process.argv[2], 'web-' + flag));
  const bodies = list
    .filter((f) => /\.(js|html|json|txt|map)$/.test(f))
    .map((f) => fs.readFileSync(f, 'utf8'))
    .join('\n');
  const hashes = new Set(list.map(hash));
  const photos = privatePhotos.filter((f) => hashes.has(hash(f)));
  const count = sentinels.filter(
    (x) => bodies.includes(x) || bodies.includes(JSON.stringify(x).slice(1, -1)),
  ).length;
  assert(bodies.includes('Your pocket caddie.'), 'wrong export');
  console.log(
    flag,
    'matching private source lines',
    count,
    'of',
    sentinels.length,
    'matched aerials',
    photos.length,
  );
  if (flag === '1') {
    assert(count >= sentinels.length * 0.75, 'founder positive control missing');
    assert.equal(photos.filter((f) => f.includes('/corrected/')).length, 18);
  } else {
    assert.equal(count, 0);
    assert.equal(photos.length, 0);
    assert(
      !/NAIP 2023|Founder raw data|TrackMan transcription|Founder bag|Committee prohibits|Competition · distance only|Advice for this round/i.test(
        bodies,
      ),
      'private or obsolete copy',
    );
    assert(!list.some((x) => /aerials|weights\.json/.test(x)), 'unexpected asset');
  }
}
