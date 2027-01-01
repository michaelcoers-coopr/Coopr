import { expect, it } from 'vitest';
import { analyze } from '@coopr/analysis';
import { previewTrackManCsv } from '@coopr/engine';
import { storedShots, toEngine } from '../src/analysis/from-round';
import { presentAnalysis } from '../src/analysis/present';
import { projectRound, restoreLanding } from '../src/landing-storage';
import { parseRoundSave, type SavedShot } from '../src/round-save';
import { safeSavedRead, safeSavedWrite } from '../src/safe-saved-read';
import { reviewSimulator } from '../src/simulator-review';

const header = 'Club,Carry [yd],Total [yd],Carry Side (+right) [yd],Intended Carry [yd],Shot';
const rows = (n: number, side = (i: number) => 4 + 2 * (i % 2)) =>
  Array.from({ length: n }, (_, i) => ['Mint', 138 + i % 5, 160, side(i), 140, i + 1].join(','));
const preview = (lines: string[]) => previewTrackManCsv([header, ...lines].join('\n'));
const stock = (lines: string[]) => reviewSimulator(preview(lines).shots, [], []).shots.map(s => ({ ...s, swingMode: 'stock' }));
const inspect = (shots: SavedShot[]) => analyze(toEngine([], storedShots(shots)));

it('reserves all precise matches before legacy matches, in either order', () => {
  const nine = stock(rows(9));
  const pair = [rows(1)[0]!, 'Mint,138,160,,140,99'];
  for (const lines of [pair, [...pair].reverse()]) {
    const reviewed = reviewSimulator(preview(lines).shots, [], nine);
    expect(reviewed.shots).toEqual([]);
    expect(reviewed.ambiguous).toBe(1);
    expect(inspect([...nine, ...reviewed.shots]).dispersion).toMatchObject({ n: 9, value: null });
  }
});

it('reports optional quote and unit errors separately from rejected shots', () => {
  for (const lines of [['Mint,140,160,4""5,140,1'], [',,,m,m,', rows(1)[0]!]]) {
    const p = preview(lines);
    expect(p.shots).toHaveLength(1);
    expect(p.shots[0]).not.toHaveProperty('carryLanding');
    expect(p.warnings.join()).toMatch(/invalid/);
  }
});

it('explains unresolved two-dimensional patterns and separates confidence from gapping', () => {
  for (const side of [(i: number) => 5 + (i % 2) * 1e-8, (i: number) => 3 + i % 5]) {
    const result = inspect(stock(rows(10, side)));
    expect(result.dispersion).toMatchObject({ confidence: 'insufficient', value: null, take: null });
    expect(presentAnalysis(result)[2]?.dispersion?.[0]?.detail).toMatch(/variation/);
  }
  const panel = presentAnalysis(inspect(stock(rows(10))))[2]!;
  expect(panel.dispersion?.[0]?.basis).toContain('10 shots · limited confidence');
  expect(panel.dispersion?.[0]?.detail).toMatch(/5 yd.*Aim 5 left/);
});

it('keeps optional measurements out of v1 and restores them after score-only rewrites', () => {
  const localShots = stock(rows(10));
  const save = parseRoundSave(JSON.stringify({ version: 1, holes: Array(18).fill(null), currentHole: 1, unit: 'm', localShots }))!;
  const data = new Map<string, string>();
  const store = { get: (k: string) => data.get(k) ?? null, put: (k: string, v: string) => data.set(k, v), list: () => [...data.keys()], drop: (k: string) => { data.delete(k); } };
  const wire = projectRound(safeSavedWrite(save, parseRoundSave), null, store);
  expect(wire).not.toContain('carryLanding');
  const down = safeSavedRead(wire, parseRoundSave)!;
  down.holes[0] = 5;
  const back = restoreLanding(down, store)!;
  expect(back.holes[0]).toBe(5);
  expect(back.localShots).toEqual(localShots);
  expect(restoreLanding(down, { ...store, get: () => null })).toEqual(down);
  expect(() => projectRound(safeSavedWrite({ ...back, localShots: [] }, parseRoundSave), down, store)).toThrow();
});
