import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { emptySnapshot, appendCompletedRound } from '../src/device/snapshot';
import { openRound } from '../src/analysis/from-round';
import { starterBag, estimatedPick } from '../src/clubs/starter';
import { FAR_COURSE_YARDS, loadPlayCourse, roundCourse, standingHole, toGreenYards } from '../src/courses/pick';
import { tvLines } from '../src/events/scoring';
import type { BoardRow } from '../src/events/types';
import { logMapHole, playersFit } from '../src/games/present';
import type { FoursomeSave } from '@coopr/games';

const here = dirname(fileURLToPath(import.meta.url));
const read = (path: string) => readFileSync(join(here, path), 'utf8');

function row(partial: Partial<BoardRow> & Pick<BoardRow, 'key' | 'name'>): BoardRow {
  return {
    groupId: partial.key,
    playerId: null,
    thru: 0,
    gross: 0,
    toPar: null,
    rank: null,
    waitlist: false,
    startingHole: null,
    mulligansUsed: 0,
    mulliganCap: 0,
    ...partial,
  };
}

describe('QA PR 7', () => {
  it('scores a normal Auburn round on the Auburn card', () => {
    const played = roundCourse('auburn-golf-course');
    expect(played.courseName).toBe('Auburn Golf Course');
    expect(played.card.reduce((sum, hole) => sum + (hole.par ?? 0), 0)).toBe(71);
    const holes = played.card.map((hole) => hole.par);
    holes[0] = (holes[0] ?? 4) + 8;
    const stored = openRound({
      id: 'round-auburn',
      holes,
      putts: holes.map(() => null),
      penalties: holes.map(() => null),
      playedOn: '2027-05-23',
      courseName: played.courseName,
      card: played.card,
    });
    expect(stored?.courseName).toBe('Auburn Golf Course');
    const gross = stored?.holes.reduce((sum, hole) => sum + (hole.strokes ?? 0), 0) ?? 0;
    const par = stored?.holes.reduce((sum, hole) => sum + (hole.par ?? 0), 0) ?? 0;
    expect(gross - par).toBe(8);
    expect(roundCourse('high-cedars-orting').courseName).toBe('High Cedars');
  });

  it('archives a finished round once for its id', () => {
    const played = roundCourse('auburn-golf-course');
    const stored = openRound({
      id: 'round-once',
      holes: played.card.map((hole) => hole.par),
      putts: played.card.map(() => null),
      penalties: played.card.map(() => null),
      playedOn: '2027-05-23',
      courseName: played.courseName,
      card: played.card,
    });
    if (!stored) throw new Error('round');
    const once = appendCompletedRound(emptySnapshot(), stored);
    const twice = appendCompletedRound(once, stored);
    expect(twice.rounds).toHaveLength(1);
    expect(twice.rounds[0]?.id).toBe('round-once');
    expect(read('../src/local-store.tsx')).toContain('finishedRef.current = true');
    expect(read('../src/local-store.tsx')).toContain('setInProgress(false)');
  });

  it('hides absurd yardage and starts on the tee you are standing on', () => {
    expect(toGreenYards(60556, FAR_COURSE_YARDS + 1)).toBeNull();
    expect(toGreenYards(954, 100)).toBeNull();
    expect(toGreenYards(380, 100)).toBe(380);
    const auburn = loadPlayCourse('auburn-golf-course');
    const tee = auburn.features.find((feature) => feature.kind === 'hole' && feature.holeRef === 10)?.rings[0]?.[0];
    expect(tee).toBeTruthy();
    if (!tee) return;
    expect(standingHole(auburn, tee)?.hole).toBe(10);
    expect(standingHole(auburn, { lat: 47.6, lon: -122.3 })).toBeNull();
  });

  it('pins the TV top five and shows starting holes before anyone posts', () => {
    const quiet = [
      row({ key: 'a', name: 'A', startingHole: 10 }),
      row({ key: 'b', name: 'B', startingHole: 1 }),
      row({ key: 'c', name: 'C', startingHole: 18 }),
    ];
    const before = tvLines(quiet, 3);
    expect(before.starting).toBe(true);
    expect(before.spinning).toEqual([]);
    expect(before.pinned.map((item) => item.startingHole)).toEqual([1, 10, 18]);
    const live = [
      row({ key: 'a', name: 'A', thru: 4, rank: 1, toPar: -1, startingHole: 1 }),
      row({ key: 'b', name: 'B', thru: 4, rank: 2, toPar: 0, startingHole: 10 }),
      row({ key: 'c', name: 'C', thru: 3, rank: 3, toPar: 1, startingHole: 18 }),
      row({ key: 'd', name: 'D', thru: 2, rank: 4, toPar: 1 }),
      row({ key: 'e', name: 'E', thru: 2, rank: 5, toPar: 2 }),
      row({ key: 'f', name: 'F', thru: 1, rank: 6, toPar: 2 }),
      row({ key: 'g', name: 'G', thru: 1, rank: 7, toPar: 3 }),
      row({ key: 'h', name: 'H' }),
    ];
    const first = tvLines(live, 0);
    const turned = tvLines(live, 1);
    expect(first.pinned.map((item) => item.key)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(turned.pinned.map((item) => item.key)).toEqual(first.pinned.map((item) => item.key));
    expect(turned.spinning[0]?.key).not.toBe(first.spinning[0]?.key);
    expect(first.yetToStart).toBe(1);
    expect(read('../app/event/[code]/tv.tsx')).toContain('tvLines');
    expect(read('../app/event/[code]/tv.tsx')).not.toContain('rows.slice(start)');
  });

  it('opens the caddie sheet from Home Ask', () => {
    expect(read('../app/index.tsx')).toContain('queueCaddieSheet()');
    expect(read('../app/index.tsx')).toContain("router.push('/play')");
    expect(read('../app/play.tsx')).toContain('consumeCaddieSheet()');
    expect(read('../app/play.tsx')).toContain('applySheet.current(true)');
  });

  it('writes the game and the map hole together', () => {
    const save: FoursomeSave = {
      id: 'game',
      courseName: 'Auburn Golf Course',
      players: [
        { id: 'you', name: 'You', courseHandicap: 0, isDeviceOwner: true },
        { id: 'pat', name: 'Pat', courseHandicap: 0, isDeviceOwner: false },
      ],
      games: [],
      holes: [],
      grossOnly: true,
      wholeUnits: false,
      finishedOn: null,
    };
    save.holes = Array.from({ length: 18 }, (_, index) => ({
      number: index + 1,
      par: 4,
      strokeIndex: index + 1,
      scores: [],
    }));
    const logged = logMapHole(save, 1, { you: 5, pat: 4 });
    expect(logged.nextHole).toBe(2);
    expect(logged.save.holes[0]?.scores.find((score) => score.playerId === 'you')?.gross).toBe(5);
    expect(logged.save.holes[0]?.scores.find((score) => score.playerId === 'pat')?.gross).toBe(4);
    expect(playersFit(375, 4)).toBe(true);
    expect(read('../app/play.tsx')).toContain('logMapHole');
    expect(read('../app/play.tsx')).toContain('game-hole-bar');
    expect(read('../app/games.tsx')).toContain("router.replace('/play')");
  });

  it('suggests the putter beside the hole', () => {
    const bag = starterBag({ handicap: 18, driverSpeed: 90 });
    expect(estimatedPick(bag, 2, true)?.label).toMatch(/Putter/i);
    expect(estimatedPick(bag, 2)?.label).toMatch(/Putter/i);
  });
});
