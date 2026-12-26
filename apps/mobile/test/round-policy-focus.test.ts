import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { it, expect } from 'vitest';
import { adviceMode, starterBag, stockCall, bagNumbers } from '@coopr/engine';
import { safeSavedRead, safeSavedWrite } from '../src/safe-saved-read';
import { emptySnapshot, parseSnapshot } from '../src/device/snapshot';
import { bank } from '../../../packages/caddie-voice/lines';
import { bookFor, nextLine, scoreTrigger, highlights } from '../src/hole/banter';
import { roundRecap } from '../src/hole/recap';
it('has one play path and never mounts the retired rules dialog', () => {
  for (const folder of ['app', 'src']) {
    const base = join(import.meta.dirname, '..', folder);
    for (const f of readdirSync(base, { recursive: true }) as string[])
      if (f.endsWith('.tsx')) {
        expect(readFileSync(join(base, f), 'utf8')).not.toMatch(
          /Committee prohibits|Advice for this round|Competition · distance only|useRoundPolicy|Round rules/i,
        );
      }
  }
  expect(readFileSync(join(import.meta.dirname, '../app/play.tsx'), 'utf8')).toContain('/cedars/play');
});
it.each(['Straight', 'Needle', 'Roast'] as const)('persists %s without changing a total-only call', (tone) => {
  const snap = emptySnapshot();
  snap.settings.tone = tone;
  const saved = safeSavedRead(safeSavedWrite(snap, parseSnapshot), parseSnapshot);
  expect(saved.settings.tone).toEqual(tone);
  const starter = starterBag(2),
    numbers = bagNumbers(starter.clubs, [], starter.numbers);
  const pick = stockCall(numbers, 420, true);
  expect(pick?.metric).toBe('total');
  const book = bookFor(saved.settings, 'auburn', 'round');
  for (let n = 1; n <= 18; n++) {
    const line = nextLine(book, tone, 'call', String(n));
    if (tone === 'Straight') expect(line).toBe('');
    else {
      expect(line).toBeTruthy();
      expect(book.used).not.toContain(line);
      book.used.push(line);
    }
    expect(stockCall(numbers, 420, true)).toEqual(pick);
  }
});
it('has at least 200 unique short original lines and only judges logged choices', () => {
  const all = Object.values(bank).flatMap((b) => [...b.Needle, ...b.Roast]);
  expect(new Set(all).size).toBe(all.length);
  expect(all.length).toBeGreaterThanOrEqual(200);
  const card = roundRecap([4, 5, 5, 5, 5, 5, 8].map((strokes, i) => ({ number: i + 1, par: 4, strokes })));
  const book = bookFor({}, 'a', '1');
  expect(highlights(card, book).worst).toMatch(/No costly/);
  expect(scoreTrigger(card, 6)).toBe('drought');
  expect(scoreTrigger(card, 7)).toBe('big');
  book.plays[7] = 'water';
  expect(scoreTrigger(card, 7, 'water')).toBe('regret');
  expect(highlights(card, book).worst).toMatch(/water/);
});
