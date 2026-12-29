import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { analyze } from '@coopr/analysis';
import { previewTrackManCsv } from '@coopr/engine';
import { storedShots, toEngine } from '../src/analysis/from-round';
import { presentAnalysis } from '../src/analysis/present';
import { parseRoundSave, ROUND_KEY } from '../src/round-save';
import { safeSavedWrite } from '../src/safe-saved-read';
import { reviewSimulator } from '../src/simulator-review';
import { readRoundSync, writeRound } from '../src/round-save-io';

const header = 'Club,Carry [yd],Total [yd],Carry Side (+right) [yd],Intended Carry [yd],Shot';
const series = (n: number, side = (i: number) => 4 + 2 * (i % 2), depth = (i: number) => i % 5 - 2, club = 'Orbit', target = 140) =>
  Array.from({ length: n }, (_, i) => [club, target + depth(i), target + 20, side(i), target, i + 1].join(','));
const csv = (...rows: string[]) => [header, ...rows].join('\n');
const stock = (text: string) => reviewSimulator(previewTrackManCsv(text).shots, [], []).shots.map(s => ({ ...s, swingMode: 'stock' }));
const inspect = (shots: ReturnType<typeof stock>) => {
  const result = analyze(toEngine([], storedShots(shots)));
  return { result, panel: presentAnalysis(result)[2]!, text: JSON.stringify(presentAnalysis(result)[2]) };
};

let values: Map<string, string>;
beforeEach(() => {
  values = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  });
  readRoundSync();
});
afterEach(() => { vi.unstubAllGlobals(); });

async function saveAndReload(shots: ReturnType<typeof stock>) {
  values.clear();
  readRoundSync();
  const save = parseRoundSave(JSON.stringify({
    version: 1, unit: 'm', holes: [4, 5, ...Array(16).fill(null)], currentHole: 3, localShots: shots,
  }))!;
  expect(await writeRound(save)).toBe(true);
  const back = readRoundSync()!;
  expect(back.localShots).toEqual(shots);
  expect(back.unit).toBe('m');
  return back;
}

it('reserves a precise reimport before a blank legacy row, in either order', async () => {
  const nine = stock(csv(...series(9)));
  await saveAndReload(nine);
  const precise = series(1)[0]!;
  const legacy = precise.replace(',4,140,1', ',,140,99');
  for (const rows of [[legacy, precise], [precise, legacy]]) {
    const reviewed = reviewSimulator(previewTrackManCsv(csv(...rows)).shots, [], readRoundSync()!.localShots);
    expect(reviewed.shots).toEqual([]);
    expect(inspect([...nine, ...reviewed.shots]).result.dispersion).toMatchObject({ n: 9, value: null });
  }
});

it('does not join stray quotes into a measured side', () => {
  const preview = previewTrackManCsv(csv('Orbit,140,170,4""5,140,1'));
  expect(preview.shots[0]?.carry).toBe(140);
  expect(preview.shots[0]).not.toHaveProperty('carryLanding');
  expect(preview.warnings.join()).toMatch(/invalid|without dispersion/i);
});

it('fails closed when a units row labels only the optional axes in meters', () => {
  const preview = previewTrackManCsv(header + '\n,,,m,m,\nOrbit,140,170,4,140,1', 'yd');
  expect(preview.shots[0]?.carryLanding).toBeUndefined();
});

it('keeps a malformed tenth side from unlocking advice after reload', async () => {
  const rows = stock(csv(...series(9), 'Orbit,142,160,5"",140,10'));
  const back = await saveAndReload(rows);
  expect(inspect(back.localShots).result.dispersion).toMatchObject({ n: 9, status: 'needs_more', value: null });
});

it('warns when a valid distance row has an unusable optional pair', () => {
  const preview = previewTrackManCsv(csv('Orbit,140,170,bad,140,1'));
  expect(preview.shots).toHaveLength(1);
  expect(preview.shots[0]).not.toHaveProperty('carryLanding');
  expect(preview.warnings.join()).toMatch(/without dispersion|invalid/i);
});

it('withholds aim for microscopic scatter and a collinear sample', async () => {
  for (const rows of [series(40, i => 5 + (i % 2) * 1e-8), series(10, i => 3 + i % 5, i => i % 5 - 2)]) {
    const back = await saveAndReload(stock(csv(...rows)));
    const seen = inspect(back.localShots);
    expect(seen.result.dispersion.value?.clubs[0]?.aimOffsetYds ?? null).toBeNull();
    expect(seen.result.dispersion.invitation ?? seen.panel.dispersion?.[0]?.detail).toMatch(/variation/);
  }
});

it('shows the withheld reason, yard units, sample count and separate gapping confidence', async () => {
  const flat = await saveAndReload(stock(csv(...series(10, () => 5))));
  const withheld = inspect(flat.localShots);
  expect(withheld.panel.dispersion?.[0]?.detail).toContain(withheld.result.dispersion.invitation);
  const ready = inspect((await saveAndReload(stock(csv(...series(10))))).localShots);
  expect(ready.panel.dispersion?.[0]?.basis).toMatch(/10 shots/);
  expect(ready.panel.dispersion?.[0]?.detail).toMatch(/5 yd/);
  expect(ready.panel.dispersion?.[0]?.detail).toMatch(/Aim 5 left/);
  if (ready.panel.confidence) expect(ready.panel.confidence).toMatch(/^Gapping/);
  const mixed = stock(csv(...series(10), ...Array.from({ length: 8 }, (_, i) => series(3, undefined, undefined, 'Test' + i, 95 + i * 10)).flat()));
  const both = inspect((await saveAndReload(mixed)).localShots);
  expect(both.result.dispersion.confidence).toBe('limited');
  expect(both.result.gapping.confidence).toBe('solid');
  expect(both.panel.confidence).toBe('Gapping · Locked in');
  expect(both.panel.dispersion?.[0]?.basis).toMatch(/limited confidence/);
});

it('keeps manual carries free of invented landing pairs and survives relaunch', async () => {
  const manual = reviewSimulator(previewTrackManCsv('Club,Carry,Shot\nOrbit,140,1', 'yd').shots, [], []).shots
    .map(s => ({ ...s, origin: 'manual' as const, swingMode: 'stock' }));
  expect(manual[0]).not.toHaveProperty('carryLanding');
  const back = await saveAndReload(manual);
  expect(back.localShots[0]).not.toHaveProperty('carryLanding');
  expect(inspect(back.localShots).result.dispersion.status).toBe('not_collected');
});

it('lets a Build 13 reader open an upgraded primary and restore pairs after that reader saves', async () => {
  const shots = stock(csv(...series(10)));
  await saveAndReload(shots);
  const wire = values.get(ROUND_KEY)!;
  expect(wire).not.toContain('carryLanding');
  const old = parseRoundSave(wire)!;
  expect(old.localShots).toHaveLength(10);
  expect(old.localShots.every(s => !s.carryLanding && s.id.startsWith('sim-pair-v1-'))).toBe(true);
  old.holes[0] = 6;
  values.set(ROUND_KEY, safeSavedWrite(old, parseRoundSave));
  const back = readRoundSync()!;
  expect(back.holes[0]).toBe(6);
  expect(back.localShots).toEqual(shots);
});
