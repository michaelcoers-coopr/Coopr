import { expect, it } from 'vitest';
import type { LocalShot } from '../src/local-store';
import type { Clip } from '../src/swing/metrics';
import { individualCarries, limit, plan, summary, transact, type Command, type Entry } from '../src/swing/journal';

const c: Clip = {
  club: '7i',
  marks: [0, 0.9, 1.2].map((time) => ({ time, points: [{ x: 0, y: 40, score: 1 }] })),
  stills: ['private-frame'],
  height: 72,
  scale: 560,
  width: 240,
  heightPx: 600,
  carry: 202,
};
const shot: LocalShot = {
  id: 'sim-1',
  clubId: 'a',
  clubLabel: '7i',
  carry: 141,
  total: 164,
  lateralMiss: 'none',
  origin: 'csv',
  environment: 'simulator',
  swingMode: 'stock',
  sourceApp: 'TrackMan transcription',
  capturedOn: null,
};
const clubs = [{ id: 'a', label: '7i' }];
const shots = individualCarries(clubs, [shot]);

function createLog(start: string | null = null) {
  let raw = start;
  const adapter = {
    read: () => raw,
    write: (s: string) => {
      raw = s;
    },
    clear: () => {
      raw = null;
    },
  };
  const run = (command: Command) => transact(adapter, command, shots);
  return { read: adapter.read, save: (entry: Entry) => run({ type: 'save', entry }), run };
}
it('keeps only summary fields on explicit save and supports update, reload, delete and clear', () => {
  const { read, save, run } = createLog();
  expect(run({ type: 'load' })).toEqual([]);
  expect(read()).toBeNull();
  const entry = summary(c, 1);
  expect(entry.carry).toBeNull();
  expect(save(entry)).toEqual([entry]);
  expect(read()).not.toMatch(/private-frame|marks|stills|points|height|name|202/);
  expect(createLog(read()).run({ type: 'load' })).toEqual([entry]);
  expect(save({ ...entry, back: 1 })).toHaveLength(1);
  save(summary(c, 2));
  expect(run({ type: 'delete', id: 1 })).toEqual([summary(c, 2)]);
  expect(run({ type: 'clear' })).toEqual([]);
  expect(read()).toBeNull();
});
it('allows one personal best per club and builds practice around the golfer’s own reference', () => {
  const { save, run } = createLog();
  for (const [id, club] of [
    [1, '7i'],
    [2, '7i'],
    [3, '8i'],
  ] as const) {
    save(summary({ ...c, club }, id));
    run({ type: 'favorite', id });
  }
  const e = run({ type: 'load' })!;
  expect(e.filter((r) => r.favorite).map((r) => r.id)).toEqual([3, 2]);
  const result = plan({ ...summary(c, 4), back: 0.5 }, e);
  expect(result.best?.id).toEqual(2);
  expect(result.focus).toContain('longer');
  expect(result.drills[0]).toContain('your best swing');
  expect(plan(summary({ ...c, club: '9i' }, 5), e).best).toBeUndefined();
});
it('accepts only individual same-club simulator carries and prevents linking them twice', () => {
  expect(
    individualCarries(clubs, [
      shot,
      { ...shot, carry: null },
      { ...shot, environment: 'course' },
      { ...shot, origin: 'tag' },
    ]),
  ).toEqual(shots);
  expect(individualCarries([...clubs, { id: 'b', label: '7i' }], [shot])).toEqual([]);
  expect(shots[0]).toMatchObject({ id: shot.id, carry: 141, source: 'TrackMan' });
  const { save } = createLog(),
    linked = summary(c, 1, shots[0]);
  expect(save({ ...linked, club: '8i' })).toBeNull();
  expect(save({ ...linked, carry: 164 })).toBeNull();
  expect(save(linked)).toEqual([linked]);
  expect(save({ ...linked, id: 2 })).toBeNull();
  expect(save(summary(c, 1))).toEqual([summary(c, 1)]);
  expect(save({ ...linked, id: 2 })).toHaveLength(2);
});
it('fails closed when storage is malformed, unavailable, over capacity or includes extra properties', () => {
  const broken = createLog('bad');
  expect(broken.save(summary(c, 1))).toBeNull();
  expect(broken.read()).toEqual('bad');
  expect(broken.run({ type: 'clear' })).toEqual([]);
  const extra = { ...summary(c, 1), stills: c.stills };
  expect(broken.save(extra)).toBeNull();
  expect(
    transact(
      {
        read: () => null,
        write: () => {
          throw Error();
        },
        clear: () => {},
      },
      { type: 'save', entry: summary(c, 1) },
      [],
    ),
  ).toBeNull();
  const full = createLog(JSON.stringify(Array.from({ length: limit }, (_, i) => summary(c, i + 1))));
  expect(full.save(summary(c, limit + 1))).toBeNull();
  expect(full.save(summary(c, 1))).toHaveLength(limit);
});

it('uses recent same-club medians only with enough history, with the chosen best taking priority', () => {
  const current = { ...summary(c, 8), carry: 125 };
  const rows = [3.5, 3.7, 6].map((t, i) => ({ ...summary(c, 7 - i), back: t * 0.3, down: 0.3, carry: 130 + i }));
  const other = { ...summary({ ...c, club: '8i' }, 3), favorite: true, carry: 200 };
  expect(plan(current, [other, ...rows.slice(0, 2)]).personal).toBe(false);
  expect(plan(current, [other, ...rows.slice(0, 2)]).carryNote).toBeNull();
  const result = plan(current, [other, ...rows, current]);
  expect(result.cue).toContain('3.70 to 1');
  expect(result.carryNote).toContain('131.0 yd');
  expect(result.focus).toContain('longer');
  const chosen = plan(current, [{ ...rows[0]!, favorite: true }, ...rows.slice(1)]);
  expect(chosen.cue).toContain('3.50 to 1');
  expect(plan({ ...current, carry: null }, rows).carryNote).toBeNull();
});

it('uses an older same-club baseline without including the three swings being scored', async () => {
  const { practiceSet } = await import('../src/swing/journal');
  const rows = [3, 3, 3, 2.9, 3.3, 4.1].map((back, i) => ({ ...summary(c, i + 1), back, down: 1 }));
  expect(practiceSet(rows, '7i')).toMatchObject({ hits: 2, goal: 3, center: 3.3 });
  expect(practiceSet(rows, 'Driver')).toBeNull();
  expect(practiceSet(rows.slice(2), '7i')).toBeNull();
  const favorite = { ...rows[0]!, favorite: true, back: 4 };
  expect(practiceSet([favorite, ...rows.slice(3)], '7i')).toMatchObject({ hits: 1, goal: 4 });
  expect(practiceSet([...rows.slice(2), { ...favorite, id: 99 }], '7i')).toBeNull();
});
