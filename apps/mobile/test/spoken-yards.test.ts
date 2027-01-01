import { expect, it } from 'vitest';
import { parseAsk } from '@coopr/engine';

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const TEENS = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function underHundred(n: number) {
  if (n < 10) return ONES[n]!;
  if (n < 20) return TEENS[n - 10]!;
  const ten = TENS[Math.floor(n / 10)]!;
  const one = n % 10;
  return one ? `${ten} ${ONES[one]}` : ten;
}
function forms(n: number) {
  const out = [String(n), `${n} yards`];
  if (n < 100) out.push(underHundred(n), `${underHundred(n)} yards`);
  else {
    const rest = n % 100;
    const hundred = Math.floor(n / 100);
    const head = hundred === 1 ? 'one hundred' : `${ONES[hundred]} hundred`;
    const tail = rest === 0 ? '' : rest < 10 ? ` oh ${ONES[rest]}` : ` ${underHundred(rest)}`;
    const andTail = rest === 0 ? '' : ` and ${rest < 10 ? ONES[rest] : underHundred(rest)}`;
    out.push(`${head}${tail}`, `${head}${tail} yards`);
    if (hundred === 1) out.push(`a hundred${andTail}`, `a hundred${andTail} yards`);
    if (hundred === 1 && rest >= 10) out.push(`one ${underHundred(rest)}`, `one ${underHundred(rest)} yards`);
    if (hundred === 2 && rest >= 10) out.push(`two ${underHundred(rest)}`, `two ${underHundred(rest)} yards`);
  }
  return out;
}

it('reads every whole yardage from 30 to 300 in common spoken forms', async () => {
  const misses: string[] = [];
  for (let n = 30; n <= 300; n++) {
    for (const phrase of forms(n)) {
      const yards = (await parseAsk(phrase)).distanceYards;
      if (yards !== n) misses.push(`${phrase} => ${yards}`);
    }
  }
  expect(misses).toEqual([]);
});

it.each(['three wood', 'fifty four degree', 'seven iron', 'the one on the left'])(
  'does not read %s as a yardage',
  async (phrase) => {
    expect((await parseAsk(phrase)).distanceYards).toBeNull();
  },
);
