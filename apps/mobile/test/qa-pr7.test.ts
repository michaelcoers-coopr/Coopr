import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { emptySnapshot, appendCompletedRound, parseSnapshot } from '../src/device/snapshot';
import { openRound } from '../src/analysis/from-round';
import { adviceLine, starterAdvice, starterBag, estimatedPick } from '../src/clubs/starter';
import { holeOverlay } from '@coopr/engine';
import { scoreFoursome, type FoursomeSave } from '@coopr/games';
import { chooseCourse, FAR_COURSE_YARDS, homePreview, loadPlayCourse, roundCourse, startHoleChoice, teeSwitchOffer, toGreenYards } from '../src/courses/pick';
import { acceptTeeSwitch, nextShotgunHole, nextUnscoredHole, readyToFinish, shotgunOrder } from '../src/events/shotgun';
import { isAskOnly, queueCaddieSheet, clearAskOnly } from '../src/caddie-open';
import { boxesOverlap, clubStripBox, coachDockLayout, playChrome, yardageCenterBox, thruPreview } from '../src/design/round-chrome';
import { finishOpenFoursome } from '../src/games/store';
import { courseCall } from '../src/design/home-copy';
import { recapSummary } from '../src/design/recap-math';
import { tvLines } from '../src/events/scoring';
import type { BoardRow } from '../src/events/types';
import { pointAtYards } from '../src/hole-fit';
import { gameStanding, logMapHole, playersFit } from '../src/games/present';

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
    expect(roundCourse('high-cedars-orting').courseName).toBe('High Cedars Golf Club');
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
    const cedars = loadPlayCourse('high-cedars-orting');
    const tee = (course: typeof auburn, hole: number) => holeOverlay(course.features, course.record.scorecard, hole).line[0];
    const auburn1 = tee(auburn, 1);
    const cedars1 = tee(cedars, 1);
    const auburn9 = tee(auburn, 9);
    const auburn10 = tee(auburn, 10);
    expect(auburn1 && cedars1 && auburn9 && auburn10).toBeTruthy();
    if (!auburn1 || !cedars1 || !auburn9 || !auburn10) return;
    expect(startHoleChoice(auburn, auburn1)).toBe(1);
    expect(startHoleChoice(cedars, cedars1)).toBe(1);
    expect(startHoleChoice(auburn, auburn10)).toBe(10);
    expect(startHoleChoice(auburn, auburn9)).toBe(9);
    const mid = holeOverlay(auburn.features, auburn.record.scorecard, 1).line;
    const fairway = pointAtYards(mid, 180);
    expect(fairway).toBeTruthy();
    if (fairway) expect(startHoleChoice(auburn, fairway)).toBe(1);
    expect(startHoleChoice(auburn, { lat: 47.6, lon: -122.3 })).toBe(1);
    const down = pointAtYards(holeOverlay(auburn.features, auburn.record.scorecard, 2).line, 55);
    expect(down).toBeTruthy();
    if (down) {
      expect(startHoleChoice(auburn, down)).toBe(1);
      expect(teeSwitchOffer(auburn, down, 1, false)).toBeNull();
      expect(teeSwitchOffer(auburn, auburn10, 1, true)).toBe(10);
      expect(teeSwitchOffer(auburn, auburn10, 1, false)).toBe(10);
      const scoredTen = Array.from({ length: 18 }, () => null as number | null);
      scoredTen[9] = 4;
      expect(teeSwitchOffer(auburn, auburn10, 4, false, false, scoredTen)).toBeNull();
      const early = Array.from({ length: 18 }, () => null as number | null);
      early[0] = 4;
      early[1] = 4;
      early[2] = 4;
      expect(teeSwitchOffer(auburn, auburn10, 4, false, false, early)).toBe(10);
    }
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
    expect(first.spinning.map((item) => item.key)).toEqual(['f', 'g']);
    expect(first.page).toBe(0);
    expect(turned.page).toBe(0);
    expect(turned.spinning.map((item) => item.key)).toEqual(['f', 'g']);
    expect(first.yetToStart).toBe(1);
    expect(read('../app/event/[code]/tv.tsx')).toContain('tvLines');
    expect(read('../app/event/[code]/tv.tsx')).not.toContain('rows.slice(start)');
    expect(read('../src/events/ui.tsx')).toContain('tvLines');
    expect(read('../src/events/web-board.tsx')).toContain('tvLines');
    expect(read('../src/events/ui.tsx')).not.toContain('boardWindow');
    expect(read('../src/events/web-board.tsx')).not.toContain('boardWindow');
  });

  it('opens the caddie sheet from Home Ask', () => {
    expect(read('../app/index.tsx')).toContain('queueCaddieSheet()');
    expect(read('../app/index.tsx')).toContain("router.push('/play')");
    expect(read('../app/play.tsx')).toContain('consumeCaddieSheet()');
    expect(read('../app/play.tsx')).toContain('applySheet.current(true)');
    const askAt = read('../app/index.tsx').indexOf('accessibilityLabel="Ask caddie"');
    const ask = read('../app/index.tsx').slice(askAt, askAt + 360);
    expect(ask).toContain('queueCaddieSheet()');
    expect(ask).not.toContain('startNewRound');
    expect(ask).not.toContain('markRoundStarted');
    expect(read('../app/play.tsx')).toContain('isAskOnly()');
    expect(read('../src/caddie-open.ts')).toContain('export function isAskOnly');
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
    expect(estimatedPick(bag, 8)?.label).toMatch(/Putter/i);
    expect(estimatedPick(bag, 40)?.label).not.toMatch(/Putter/i);
  });

  it('plays 18 holes from the start hole and finishes on the last of that loop', () => {
    expect(shotgunOrder(1)).toHaveLength(18);
    expect(shotgunOrder(1)[17]).toBe(18);
    expect(nextShotgunHole(18, 1, 'next')).toBeNull();
    expect(shotgunOrder(10)).toHaveLength(18);
    expect(shotgunOrder(10)[0]).toBe(10);
    expect(shotgunOrder(10)[17]).toBe(9);
    expect(nextShotgunHole(18, 10, 'next')).toBe(1);
    expect(nextShotgunHole(9, 10, 'next')).toBeNull();
    expect(shotgunOrder(18)[0]).toBe(18);
    expect(shotgunOrder(18)[1]).toBe(1);
    expect(shotgunOrder(18)[17]).toBe(17);
    expect(nextShotgunHole(18, 18, 'next')).toBe(1);
    expect(nextShotgunHole(17, 18, 'next')).toBeNull();
    const play = read('../app/play.tsx');
    expect(play).toContain('readyToFinish(hole.holeNumber, playStart, holes)');
    expect(play).not.toContain('current >= 18');
    expect(play).toContain('startPicked.current = true');
    expect(play).toContain('setStartingHole(holeNo)');
    expect(play).not.toContain('standingHole');
    expect(play).not.toContain('shouldAutoAdvance');
  });

  it('prints the Nassau settle-up, including an 18-0 for 3 BB', () => {
    const players = [
      { id: 'rookie', name: 'Rookie', courseHandicap: 0, isDeviceOwner: true },
      { id: 'dave', name: 'Dave', courseHandicap: 0, isDeviceOwner: false },
    ];
    const holes = Array.from({ length: 18 }, (_, index) => ({
      number: index + 1,
      par: 4,
      strokeIndex: index + 1,
      scores: [
        { playerId: 'rookie', gross: 3, pickup: false },
        { playerId: 'dave', gross: 5, pickup: false },
      ],
    }));
    const save: FoursomeSave = {
      id: 'sweep',
      courseName: 'Auburn Golf Course',
      players,
      grossOnly: true,
      wholeUnits: false,
      finishedOn: null,
      games: [{ kind: 'nassau', stake: null, front: null, back: null, total: null, press: null, teamA: ['rookie'], teamB: ['dave'] }],
      holes,
    };
    const line = scoreFoursome(save).games.find((game) => game.kind === 'nassau')?.line;
    expect(line).toBe('Rookie 18 up, Dave owes Rookie 3 BB');
    expect(gameStanding(save).detail).toBe('Rookie 18 up, Dave owes Rookie 3 BB');
    expect(gameStanding(save).chip).toBe('Rookie 18 up');
  });

  it('keeps a finished round read-only and resets an unentered game chip', () => {
    const play = read('../app/play.tsx');
    const games = read('../app/games.tsx');
    const dock = read('../src/design/score-dock.tsx');
    expect(play).toContain('if (roundFinished && !isAskOnly()) startNewRound()');
    expect(play).toContain('if (roundFinished) return;');
    expect(games).toContain('finished || !readOpenFoursome()');
    expect(games).toContain('if (finished) startNewRound()');
    expect(games).not.toContain("if (step === 'play' && save) router.replace('/play')");
    expect(play).toContain('setGuestGross({})');
    expect(play).toContain("guestGross[golfer.id] == null ? '—'");
    expect(dock).toContain('commit(true, true)');
    expect(dock).toContain('entered ? shown : null');
    expect(games).toContain('freshPlayers(displayName)');
  });

  it('shows only played nines and the club name golfers use', () => {
    const front = recapSummary([
      { par: 4, strokes: 4, putts: null, fairway: null, gir: null },
      ...Array.from({ length: 17 }, () => ({ par: 4, strokes: null, putts: null, fairway: null, gir: null })),
    ]);
    expect(front.nines).toBe('Front 4 (E)');
    expect(front.nines).not.toContain('Back');
    expect(courseCall('Cedars At High Cedars Golf Club')).toBe('High Cedars Golf Club');
    expect(read('../app/play.tsx')).toContain('courseCall(pilot.record.name)');
    expect(read('../app/recap.tsx')).toContain('gameNote');
  });

  it('keeps ASK off the center yardage at every phone size', () => {
    const sizes = [
      { width: 375, height: 667 },
      { width: 390, height: 844 },
      { width: 393, height: 852 },
      { width: 430, height: 932 },
      { width: 667, height: 375 },
    ];
    for (const size of sizes) {
      const chrome = playChrome({ screenWidth: size.width, screenHeight: size.height, safe: { top: 20, right: 0, bottom: 0, left: 0 } });
      const center = yardageCenterBox(chrome.plate);
      expect(boxesOverlap(chrome.menu, center)).toBe(false);
      expect(boxesOverlap(chrome.menu, chrome.plate)).toBe(false);
      const stack = coachDockLayout({ screenWidth: size.width, screenHeight: size.height });
      expect(boxesOverlap(stack.coach, stack.dock)).toBe(false);
      expect(stack.line.y).toBeGreaterThanOrEqual(stack.coach.y);
      expect(stack.line.y + stack.line.h).toBeLessThanOrEqual(stack.dock.y);
    }
    const play = read('../app/play.tsx');
    expect(play).toContain('left: chrome.menu.x');
    expect(play).toContain('testID="coach-line"');
    expect(play).toContain('testID="game-standing"');
  });

  it('saves one round on the course that was played', () => {
    const save: FoursomeSave = {
      id: 'auburn-game',
      courseName: 'Auburn Golf Course',
      players: [
        { id: 'you', name: 'You', courseHandicap: 0, isDeviceOwner: true },
        { id: 'pat', name: 'Pat', courseHandicap: 0, isDeviceOwner: false },
      ],
      games: [],
      holes: [{ number: 1, par: 4, strokeIndex: 1, scores: [{ playerId: 'you', gross: 4, pickup: false }] }],
      grossOnly: true,
      wholeUnits: false,
      finishedOn: null,
    };
    const played = roundCourse('auburn-golf-course');
    const round = openRound({
      id: 'round-auburn-game',
      holes: played.card.map((hole) => (hole.holeNumber === 1 ? 4 : null)),
      putts: played.card.map(() => null),
      penalties: played.card.map(() => null),
      playedOn: '2027-05-23',
      courseName: played.courseName,
      card: played.card,
    });
    if (!round) throw new Error('round');
    const withRound = appendCompletedRound(emptySnapshot(), round);
    expect(withRound.rounds).toHaveLength(1);
    expect(withRound.rounds[0]?.courseName).toBe('Auburn Golf Course');
    expect(read('../src/games/store.ts')).toContain('recordRound?: boolean');
    expect(read('../src/games/store.ts')).not.toContain("courseName: 'High Cedars'");
    expect(read('../app/play.tsx')).toContain('recordRound: false');
    void save;
  });

  it('picks the start hole on the GPS course, and offers a tee before hole 1 is scored', () => {
    const auburn = loadPlayCourse('auburn-golf-course');
    const tee = (hole: number) => holeOverlay(auburn.features, auburn.record.scorecard, hole).line[0];
    for (const hole of [7, 10, 18]) {
      const here = tee(hole);
      expect(here).toBeTruthy();
      if (!here) continue;
      const choice = chooseCourse({ here, selectedKey: 'high-cedars-orting', eventKey: null });
      expect(choice.key).toBe('auburn-golf-course');
      expect(startHoleChoice(loadPlayCourse(choice.key), here)).toBe(hole);
    }
    const ten = tee(10);
    expect(ten).toBeTruthy();
    if (ten) expect(teeSwitchOffer(auburn, ten, 1, false, true)).toBe(10);
    expect(teeSwitchOffer(auburn, ten ?? { lat: 0, lon: 0 }, 4, false, false)).toBe(10);
    const seattle = chooseCourse({ here: { lat: 47.6062, lon: -122.3321 }, selectedKey: 'high-cedars-orting', eventKey: null });
    expect(seattle.ask).toBe(false);
    expect(seattle.key).toBe('high-cedars-orting');
    expect(toGreenYards(60539, FAR_COURSE_YARDS + 1)).toBeNull();
    expect(read('../app/play.tsx')).toContain('groundShown ?');
  });

  it('uses the putter on the advice line inside 10 yards and on the green', () => {
    const bag = starterBag({ handicap: 18, driverSpeed: 90 });
    expect(starterAdvice(bag, 3)).toBe('Putter');
    expect(starterAdvice(bag, 15, true)).toBe('Putter');
    expect(starterAdvice(bag, 15, false)).not.toBe('Putter');
    expect(estimatedPick(bag, 3, true)?.label).toMatch(/Putter/i);
    expect(estimatedPick(bag, 15, true)?.label).toMatch(/Putter/i);
    const pars = Array.from({ length: 18 }, () => 4);
    const strokes = Array.from({ length: 18 }, (_, index) => (index < 2 ? 4 : null));
    expect(thruPreview(strokes, pars, 3, null)).toBe('Thru 2 · E');
    expect(thruPreview(strokes, pars, 3, 5)).toBe('Thru 3 · +1');
    queueCaddieSheet();
    expect(isAskOnly()).toBe(true);
    expect(isAskOnly()).toBe(true);
    clearAskOnly();
    expect(isAskOnly()).toBe(false);
    expect(read('../app/play.tsx')).toContain('if (path === \'/play\' && !roundFinished && !isAskOnly()) markRoundStarted()');
    expect(read('../app/index.tsx')).toContain('clearAskOnly()');
  });

  it('advances only to unscored holes and finishes on the hole that completes the card', () => {
    const scores = Array.from({ length: 18 }, () => null as number | null);
    for (const hole of [1, 2, 3, 10, 11, 12, 13, 14, 15, 16, 17, 18]) scores[hole - 1] = 4;
    expect(nextUnscoredHole(18, 1, scores)).toBe(4);
    expect(nextUnscoredHole(9, 1, scores)).toBe(4);
    for (const hole of [4, 5, 6, 7, 8]) scores[hole - 1] = 4;
    expect(nextUnscoredHole(8, 1, scores)).toBe(9);
    expect(nextUnscoredHole(9, 1, scores)).toBeNull();
    expect(readyToFinish(9, 1, scores)).toBe(true);
    expect(readyToFinish(18, 1, scores)).toBe(false);
    scores[8] = 4;
    expect(nextUnscoredHole(9, 1, scores)).toBeNull();
    expect(readyToFinish(9, 1, scores)).toBe(true);
    expect(readyToFinish(18, 1, scores)).toBe(true);
  });

  it('states a full-shot carry without the average sentence', () => {
    const bag = starterBag({ handicap: null, driverSpeed: null });
    expect(adviceLine(bag, 383, false)).toBe('Driver carries about 210, 173 left after.');
    expect(adviceLine(bag, 160, false)).toBe('Estimated. 5 iron carries about 160.');
    expect(adviceLine(bag, 140, false)).toBe('Estimated. 7 iron carries about 140.');
    expect(adviceLine(bag, 145, false)).toBe('Estimated. 6 iron carries about 150.');
    expect(adviceLine(bag, 15, false)).toBe('Chip, about 15 yards.');
    expect(adviceLine(bag, 15, true)).toBe('Putter');
    expect(adviceLine(bag, 140, false)).not.toMatch(/All-player average|dead on|short of|long of/);
  });

  it('restarts an unscored round when the tee switch is accepted', () => {
    const blank = Array.from({ length: 18 }, () => null);
    const moved = acceptTeeSwitch(blank, 1, 10);
    expect(moved.start).toBe(10);
    expect(moved.hole).toBe(10);
    expect(moved.last).toBe(9);
    const scored = blank.slice();
    scored[0] = 4;
    const kept = acceptTeeSwitch(scored, 1, 10);
    expect(kept.start).toBe(1);
    expect(kept.hole).toBe(10);
    expect(kept.last).toBe(18);
    expect(read('../app/play.tsx')).toContain('acceptTeeSwitch(holes, playStart, teeOffer)');
    expect(read('../app/play.tsx')).toContain("backgroundColor: '#0B1F3A'");
    expect(read('../app/play.tsx')).toContain('minHeight: 56, borderRadius: 14, backgroundColor: \'#0B1F3A\'');
  });

  it('saves the game result on the round the recap and past rounds read', () => {
    const played = roundCourse('auburn-golf-course');
    const stored = openRound({
      id: 'round-game',
      holes: played.card.map((hole) => hole.par),
      putts: played.card.map(() => null),
      penalties: played.card.map(() => null),
      playedOn: '2027-05-23',
      courseName: played.courseName,
      card: played.card,
      gameNote: 'Rookie 18 up, Dave owes Rookie 3 BB',
    });
    expect(stored?.gameNote).toBe('Rookie 18 up, Dave owes Rookie 3 BB');
    const snap = parseSnapshot(JSON.stringify({ version: 1, rounds: [stored] }));
    expect(snap.rounds[0]?.gameNote).toBe('Rookie 18 up, Dave owes Rookie 3 BB');
    expect(read('../app/recap.tsx')).toContain('readArchive()');
    expect(read('../app/round/[id].tsx')).toContain('round?.gameNote');
    expect(read('../src/local-store.tsx')).toContain('gameNote: note');
  });

  it('keeps ASK off the club strip and does not quote a full-swing carry for a chip', () => {
    const safe = { top: 0, right: 0, bottom: 0, left: 0 };
    const strip = clubStripBox({ screenWidth: 667, screenHeight: 375, safe });
    const chrome = playChrome({ screenWidth: 667, screenHeight: 375, safe });
    expect(boxesOverlap(strip, chrome.menu)).toBe(false);
    const bag = starterBag({ handicap: 18, driverSpeed: 90 });
    const chip = adviceLine(bag, 15, false);
    expect(chip).toBe('Chip, about 15 yards.');
    expect(chip).not.toMatch(/68|carries about/i);
    expect(adviceLine(bag, 15, true)).toBe('Putter');
    expect(adviceLine(bag, 3, false)).toBe('Putter');
    const seattle = homePreview({ here: { lat: 47.6062, lon: -122.3321 }, selectedKey: null });
    expect(seattle.offCourse).toBe(true);
    expect(seattle.pill).toBe('PICK A COURSE');
    expect(seattle.key).toBeNull();
    const last = homePreview({ here: { lat: 47.6062, lon: -122.3321 }, selectedKey: 'high-cedars-orting' });
    expect(last.offCourse).toBe(true);
    expect(last.pill).toBe('HIGH CEDARS GOLF CLUB');
    expect(last.pill).not.toMatch(/Hole/i);
  });
});
