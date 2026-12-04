import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { auburnHoleCard } from '../src/events/auburn-card';
import { cartGlance, glanceAboveFold } from '../src/events/glance';
import { glanceGreenYards, holeLine, pointAlongLine } from '../src/events/green';
import { mulliganLine } from '../src/events/mulligans';
import { boardIsFinal, contestWinnerLines, COUNTBACK_NOTE, leaderboard, rankLabel, TV_PAGE, tvBoardMetrics, tvLines } from '../src/events/scoring';
import { currentPlayingHole } from '../src/events/shotgun';
import { duplicateStartLabels, nextOpenStart } from '../src/events/starts';
import { eventStamp } from '../src/events/stamp';
import { cachedPublicEvent, rememberPublicEvent } from '../src/events/client';
import { boxesOverlap, cartGlanceBox, clubChipBox, eventMarkBox, playChrome } from '../src/design/round-chrome';
import { createEventStore } from '../src/events/store';
import type { PublicEvent } from '../src/events/types';
import { parseRosterCsv, publicPlayerName } from '../src/events/teams-csv';
import { sampleLogo } from '../src/events/demo';

function roster(count: number): string {
  const lines = ['Team,P1 Name'];
  for (let index = 1; index <= count; index += 1) lines.push(`Team ${index},Golfer ${index}`);
  return lines.join('\n');
}

function store() {
  let n = 17;
  return createEventStore({
    now: () => '2026-06-14T15:00:00.000Z',
    rng: () => {
      n = (n * 48271) % 2147483647;
      return n / 2147483647;
    },
  });
}

function read(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8');
}

describe('Panthers QA', () => {
  it('H1 stores a start time from create and manage and stamps it', () => {
    const events = store();
    const made = events.create({
      name: 'Panthers Golf Classic',
      charityName: 'Panthers',
      date: '2027-05-23',
      startTime: '7:30',
      format: 'scramble',
      startStyle: 'shotgun',
      groups: [{ name: 'River', players: [{ name: 'Casey', role: 'scorer' }] }],
    });
    if (!made.ok) throw new Error(made.error);
    expect(made.event.startTime).toBe('07:30');
    expect(eventStamp(made.event)).toBe('Panthers Golf Classic · Sun May 23 2027 · 7:30 AM shotgun');
    const moved = events.update(made.event.code, made.organizerToken, { startTime: '08:00' });
    if (!moved.ok) throw new Error(moved.error);
    expect(eventStamp(moved.event)).toContain('8:00 AM shotgun');
    expect(events.update(made.event.code, made.organizerToken, { startTime: 'noon' })).toMatchObject({ ok: false, status: 400 });
    expect(read('../app/event/new.tsx')).toContain('accessibilityLabel="Start time"');
    expect(read('../app/event/manage.tsx')).toContain('accessibilityLabel="Start time"');
    for (const file of ['../src/events/ui.tsx', '../src/events/web-board.tsx', '../app/event/[code]/tv.tsx']) {
      expect(read(file)).toContain('eventStamp(');
    }
  });

  it('H2 follows the next unscored hole and shows that hole number', () => {
    const events = store();
    const board = events.ensureDemo();
    const team = board.groups[0];
    if (!team) throw new Error('team');
    const glance = cartGlance(board, team.id, eventStamp(board));
    expect(currentPlayingHole(1, [4, 4, 5, 3])).toBe(5);
    expect(glance.hole).toBe(5);
    expect(glance.start).toBe('1A');
    expect(read('../app/event/[code]/glance.tsx')).toContain('HOLE');
    expect(read('../app/event/[code]/glance.tsx')).not.toContain('groups[0]');
  });

  it('H3 shows the current hole from tee, fairway, and green, and blanks off the corridor', () => {
    for (let hole = 1; hole <= 18; hole += 1) {
      const line = holeLine('auburn-golf-course', hole);
      expect(line.length).toBeGreaterThan(1);
      for (const fraction of [0, 0.4, 0.6, 1]) {
        const here = pointAlongLine(line, fraction);
        const yards = glanceGreenYards('auburn-golf-course', hole, here);
        expect(yards?.estimated, `hole ${hole} at ${fraction}`).toBe(true);
        expect(yards?.front).toEqual(expect.any(Number));
        expect(yards?.center).toEqual(expect.any(Number));
        expect(yards?.back).toEqual(expect.any(Number));
      }
    }
    expect(glanceGreenYards('auburn-golf-course', 1, { lat: 47.6062, lon: -122.3321 })).toBeNull();
    const tee = pointAlongLine(holeLine('auburn-golf-course', 1), 0);
    expect(glanceGreenYards('auburn-golf-course', 1, tee && { lat: tee.lat + 0.02, lon: tee.lon })).toBeNull();
    expect(read('../app/event/[code]/glance.tsx')).toContain('watchPositionAsync');
  });

  it('M1 puts a cart glance button on home, play, the round menu, and the live event sheet', () => {
    expect(read('../app/index.tsx')).toContain('accessibilityLabel="Cart glance"');
    expect(read('../app/play.tsx')).toContain('accessibilityLabel="Cart glance"');
    expect(read('../src/design/score-dock.tsx')).toContain('accessibilityLabel="Cart glance"');
    expect(read('../app/event/index.tsx')).toContain('label="Cart glance"');
  });

  it('M2 does not treat the first team as the phone that has not joined', () => {
    const screen = read('../app/event/[code]/glance.tsx');
    expect(screen).toContain('Join your team');
    expect(screen).toContain('session?.code === code');
    expect(screen).not.toContain('groups[0]');
  });

  it('M3 keeps gross, to par, and place labeled above a 568-tall phone', () => {
    const blocks = glanceAboveFold();
    const chrome = 56 + 32;
    const sum = chrome + blocks.reduce((total, block) => total + block.minHeight, 0);
    expect(sum).toBeLessThanOrEqual(568);
    const screen = read('../app/event/[code]/glance.tsx');
    expect(screen).toContain('GROSS');
    expect(screen).toContain('TO PAR');
    expect(screen).toContain('PLACE');
    expect(screen.indexOf('GROSS')).toBeLessThan(screen.indexOf("Men's handicap"));
  });

  it('M4 adds a late team after a score without clearing it', () => {
    const events = store();
    const made = events.create({
      name: 'Late',
      charityName: 'Panthers',
      date: '2027-05-23',
      startTime: '07:30',
      format: 'scramble',
      startStyle: 'shotgun',
      groups: [{ name: 'Early', players: [{ name: 'Casey', role: 'scorer' }] }],
    });
    if (!made.ok) throw new Error(made.error);
    const seeded = events.update(made.event.code, made.organizerToken, { starts: [{ groupId: made.event.groups[0]?.id, hole: 1 }] });
    if (!seeded.ok) throw new Error(seeded.error);
    const group = seeded.event.groups[0];
    const player = group?.players[0];
    if (!group || !player) throw new Error('group');
    const posted = events.applyScore(made.event.code, { organizer: made.organizerToken, guest: null }, {
      groupId: group.id,
      playerId: player.id,
      hole: 1,
      strokes: 4,
      clientSeq: 1,
      idempotencyKey: 'late-score-1',
    });
    expect(posted.ok).toBe(true);
    const added = events.update(made.event.code, made.organizerToken, { addTeam: { name: 'Late Team' } });
    if (!added.ok) throw new Error(added.error);
    expect(added.event.groups.map((item) => item.name)).toEqual(['Early', 'Late Team']);
    expect(added.event.rows.find((row) => row.name === 'Early')?.thru).toBe(1);
    const open = nextOpenStart(seeded.event.groups);
    expect(added.event.groups[1]?.startingHole).toBe(open?.hole);
    expect(added.event.groups[1]?.startWave).toBe(open?.wave);
  });

  it('M5 rejects a start hole outside 1 to 18 and an unknown team', () => {
    const events = store();
    const made = events.create({
      name: 'Starts',
      charityName: 'Panthers',
      date: '2027-05-23',
      format: 'scramble',
      startStyle: 'shotgun',
      groups: [{ name: 'River', players: [{ name: 'Casey', role: 'scorer' }] }],
    });
    if (!made.ok) throw new Error(made.error);
    const group = made.event.groups[0];
    if (!group) throw new Error('group');
    expect(events.update(made.event.code, made.organizerToken, { starts: [{ groupId: group.id, hole: 19 }] })).toMatchObject({ ok: false, status: 400 });
    expect(events.update(made.event.code, made.organizerToken, { starts: [{ groupId: 'missing', hole: 1 }] })).toMatchObject({ ok: false, status: 400 });
    const screen = read('../app/event/manage.tsx');
    expect(screen.indexOf('{error ? <Note>{error}</Note>')).toBeLessThan(screen.indexOf('accessibilityLabel="Starting holes"'));
    expect(screen).toContain('startError');
    expect(screen).toContain('Starting holes are 1 to 18.');
  });

  it('M6 gives the event back control a 56px target', () => {
    expect(read('../app/event/_layout.tsx')).toContain('minWidth: 56, minHeight: 56');
  });

  it('M7 strips handicap notes from imported names', () => {
    expect(publicPlayerName('Mate 1b (hcp 9)')).toBe('Mate 1b');
    expect(publicPlayerName('Casey (12)')).toBe('Casey');
    const sheet = parseRosterCsv('Name,Teammates\nMate 1b (hcp 9),Quinn (handicap 4); Riley');
    if (!sheet.ok) throw new Error(sheet.error);
    expect(sheet.teams[0]?.players).toEqual(['Mate 1b', 'Quinn', 'Riley']);
    const bare = parseRosterCsv('Team\nLate Only');
    if (!bare.ok) throw new Error(bare.error);
    expect(bare.teams[0]).toEqual({ name: 'Late Only', players: [] });
  });

  it('L1 warns when two teams share 12A', () => {
    expect(duplicateStartLabels([
      { startingHole: 12, startWave: 'A' },
      { startingHole: 12, startWave: 'A' },
      { startingHole: 12, startWave: 'B' },
    ])).toEqual(['12A']);
    expect(read('../app/event/manage.tsx')).toContain('Two teams share');
    expect(read('../src/events/web-board.tsx')).not.toContain('Two teams share');
    expect(read('../app/event/[code]/tv.tsx')).not.toContain('Two teams share');
  });

  it('L2 blocks a lock with a blank winner and lets the organizer unlock', () => {
    const events = store();
    const made = events.create({
      name: 'Awards',
      charityName: 'Panthers',
      date: '2027-05-23',
      format: 'scramble',
      startStyle: 'shotgun',
      groups: [{ name: 'River', players: [{ name: 'Casey', role: 'scorer' }] }],
    });
    if (!made.ok) throw new Error(made.error);
    const holes = events.update(made.event.code, made.organizerToken, { closestToPin: [7] });
    if (!holes.ok) throw new Error(holes.error);
    expect(events.update(made.event.code, made.organizerToken, { lockContests: true })).toMatchObject({ ok: false, status: 400 });
    const saved = events.update(made.event.code, made.organizerToken, { contestAward: { kind: 'closest', hole: 7, winner: 'Casey' } });
    if (!saved.ok) throw new Error(saved.error);
    const locked = events.update(made.event.code, made.organizerToken, { lockContests: true });
    if (!locked.ok) throw new Error(locked.error);
    expect(contestWinnerLines(locked.event)).toEqual(['Closest to the pin · hole 7 · Casey']);
    const opened = events.update(made.event.code, made.organizerToken, { lockContests: false });
    if (!opened.ok) throw new Error(opened.error);
    expect(opened.event.contestsLocked).toBe(false);
    expect(contestWinnerLines(opened.event)).toEqual([]);
    expect(read('../app/event/[code]/tv.tsx')).toContain('contestWinnerLines');
  });

  it('L4 builds the mulligan line from the event', () => {
    expect(mulliganLine({ name: 'Saturday Scramble', mulliganMax: 2, mulliganScope: 'player' })).toBe('Saturday Scramble is 2 mulligans per player.');
    expect(read('../src/events/web-board.tsx')).toContain('mulliganLine(event)');
    expect(read('../src/events/web-board.tsx')).not.toContain('Panthers Golf Classic is 4 per team');
  });

  it('L6 searches the check-in desk and refreshes it', () => {
    const screen = read('../app/event/check-in.tsx');
    expect(screen).toContain('accessibilityLabel="Search teams"');
    expect(screen).toContain('POLL_MS');
  });

  it('L7 labels gold as a tee and the stroke index as the men\'s handicap', () => {
    const card = auburnHoleCard(1);
    expect(card?.gold).toBeGreaterThan(0);
    expect(card?.strokeIndex).not.toBe(card?.gold);
    const screen = read('../app/event/[code]/glance.tsx');
    expect(screen).toContain("Men's handicap");
    expect(screen).toContain('Gold');
    expect(screen).not.toContain('Hcp');
  });

  it('L8 keeps a placeholder logo readable on navy', () => {
    const logo = sampleLogo('Sample Title Sponsor', '#0B1F3A', '#FFFFFF');
    expect(logo.startsWith('data:image/svg+xml')).toBe(true);
    const mark = read('../src/events/ui.tsx');
    expect(mark).toContain('data:image/svg');
    expect(mark).toContain('backgroundColor: ink.card');
    expect(read('../app/play.tsx')).toContain('<LogoMark');
    expect(read('../app/play.tsx')).not.toContain('source={{ uri: liveMark.logoUrl }}');
  });

  it('rejects an email or a phone number as a team name, and a duplicate name', () => {
    const events = store();
    const made = events.create({
      name: 'Names',
      charityName: 'Panthers',
      date: '2027-05-23',
      format: 'scramble',
      startStyle: 'shotgun',
      groups: [{ name: 'River', players: [{ name: 'Casey', role: 'scorer' }] }],
    });
    if (!made.ok) throw new Error(made.error);
    expect(events.update(made.event.code, made.organizerToken, { addTeam: { name: 'late@example.com' } })).toMatchObject({ ok: false, status: 400 });
    expect(events.update(made.event.code, made.organizerToken, { addTeam: { name: '253-555-0100' } })).toMatchObject({ ok: false, status: 400 });
    expect(events.update(made.event.code, made.organizerToken, { addTeam: { name: 'river' } })).toMatchObject({ ok: false, status: 400 });
    const added = events.update(made.event.code, made.organizerToken, { addTeam: { name: 'Late Team' } });
    if (!added.ok) throw new Error(added.error);
    expect(added.event.groups.map((group) => group.name)).toContain('Late Team');
  });

  it('warns when the starts are full and leaves a finished team on its start', () => {
    const events = store();
    const made = events.create({
      name: 'Full',
      charityName: 'Panthers',
      date: '2027-05-23',
      format: 'scramble',
      startStyle: 'shotgun',
      groups: [{ name: 'Open', players: [{ name: 'Casey', role: 'scorer' }] }],
    });
    if (!made.ok) throw new Error(made.error);
    const imported = events.importTeams(made.event.code, made.organizerToken, roster(36));
    if (!imported.ok) throw new Error(imported.error);
    expect(nextOpenStart(imported.event.groups)).toBeNull();
    const extra = events.update(made.event.code, made.organizerToken, { addTeam: { name: 'Late Team' } });
    if (!extra.ok) throw new Error(extra.error);
    expect(extra.event.groups.find((group) => group.name === 'Late Team')?.startingHole).toBeNull();
    expect(read('../app/event/manage.tsx')).toContain('Set a start by hand');
    const first = extra.event.groups[0];
    const player = first?.players[0];
    if (!first || !player) throw new Error('team');
    for (let hole = 1; hole <= 18; hole += 1) {
      const posted = events.applyScore(made.event.code, { organizer: made.organizerToken, guest: null }, {
        groupId: first.id,
        playerId: player.id,
        hole,
        strokes: 4,
        clientSeq: hole,
        idempotencyKey: `finish-hole-${hole}`,
      });
      expect(posted.ok).toBe(true);
    }
    expect(events.update(made.event.code, made.organizerToken, { starts: [{ groupId: first.id, hole: 4 }] })).toMatchObject({ ok: false, status: 400 });
  });

  it('shows FINISHED for a full card and keeps a cached board when the host is down', () => {
    const holes = Array.from({ length: 18 }, () => 4);
    const glance = cartGlance(
      {
        groups: [{ id: 'g', name: 'Done', nameClaimed: true, waitlist: false, startingHole: 1, startWave: 'A', players: [{ id: 'p', name: '', role: 'scorer', claimed: false }] }],
        rows: [{ key: 'g', groupId: 'g', playerId: null, name: 'Done', thru: 18, gross: 72, toPar: 1, rank: 1, waitlist: false, startingHole: 1, startWave: 'A', holes, mulligansUsed: 0, mulliganCap: 0 }],
      } as PublicEvent,
      'g',
      'stamp',
    );
    expect(glance.finished).toBe(true);
    expect(read('../app/event/[code]/glance.tsx')).toContain('FINISHED');
    const saved: Record<string, string> = {};
    const memory = { getItem: (key: string) => saved[key] ?? null, setItem: (key: string, value: string) => { saved[key] = value; } };
    rememberPublicEvent({ code: 'LATE', name: 'Late', groups: [], rows: [] } as unknown as PublicEvent, memory);
    expect(cachedPublicEvent('LATE', memory)?.name).toBe('Late');
    expect(read('../app/event/check-in.tsx')).toContain('No scorer yet');
    expect(read('../app/event/check-in.tsx')).toContain('Starts');
    expect(read('../app/event/awards.tsx')).toContain('Save longest drive');
    expect(read('../app/event/awards.tsx')).toContain('Save closest to the pin');
    expect(read('../app/play.tsx')).toContain('width: 56, height: 56');
  });

  it('uses the phone hole and the latest local score when the cached board is behind', () => {
    const cached = Array.from({ length: 18 }, (_, index) => (index < 13 ? 4 : null));
    const glance = cartGlance(
      {
        name: 'Panthers',
        pars: Array.from({ length: 18 }, () => 4),
        groups: [{ id: 'g', name: 'Cats', nameClaimed: true, waitlist: false, startingHole: 1, startWave: 'A', players: [] }],
        rows: [{ key: 'g', groupId: 'g', playerId: null, name: 'Cats', thru: 13, gross: 52, toPar: 0, rank: 1, waitlist: false, startingHole: 1, startWave: 'A', holes: cached, mulligansUsed: 0, mulliganCap: 0 }],
      } as PublicEvent,
      'g',
      'stamp',
      {
        holes: cached.map((strokes, index) => (index === 13 || index === 14 ? 5 : strokes)),
        currentHole: 16,
        outbox: [{ hole: 15, strokes: 5, clientSeq: 2 }],
      },
    );
    expect(glance.hole).toBe(16);
    expect(glance.thru).toBe(15);
    expect(glance.finished).toBe(false);
    expect(glance.gross).toBe(13 * 4 + 10);
  });

  it('lets a team be created with a placeholder scorer and a second claim watches', () => {
    const events = store();
    const made = events.create({
      name: 'Bare',
      charityName: 'Panthers',
      date: '2027-05-23',
      startTime: '07:30',
      format: 'scramble',
      startStyle: 'shotgun',
      groups: [{ name: 'Open', players: [{ name: '', role: 'scorer' }] }],
    });
    if (!made.ok) throw new Error(made.error);
    expect(made.event.groups[0]?.players[0]?.name).toBe('');
    const group = made.event.groups[0];
    const scorer = group?.players[0];
    if (!group || !scorer) throw new Error('scorer');
    const first = events.join(made.event.code, { groupId: group.id, playerId: scorer.id, playerName: 'Casey' });
    if (!first.ok) throw new Error(first.error);
    expect(first.role).toBe('scorer');
    const second = events.join(made.event.code, { groupId: group.id, playerId: scorer.id, playerName: 'Quinn' });
    if (!second.ok) throw new Error(second.error);
    expect(second.role).toBe('viewer');
  });

  it('keeps Cart glance clear of the plate and the par dock on every phone width', () => {
    const safe = { top: 0, right: 0, bottom: 0, left: 0 };
    for (const size of [
      { width: 320, height: 568 },
      { width: 375, height: 667 },
      { width: 390, height: 844 },
      { width: 414, height: 896 },
      { width: 430, height: 932 },
    ]) {
      const chrome = playChrome({ screenWidth: size.width, screenHeight: size.height, safe });
      const glance = cartGlanceBox({ screenWidth: size.width, screenHeight: size.height, safe });
      const dock = { x: 0, y: size.height - 8 - chrome.actionHeight, w: size.width, h: chrome.actionHeight };
      expect(glance.w, `${size.width}`).toBe(56);
      expect(glance.h, `${size.width}`).toBe(56);
      expect(boxesOverlap(glance, chrome.plate), `${size.width} plate`).toBe(false);
      expect(boxesOverlap(glance, chrome.menu), `${size.width} ask`).toBe(false);
      expect(boxesOverlap(glance, dock), `${size.width} dock`).toBe(false);
      expect(glance.x + glance.w).toBeLessThanOrEqual(size.width);
      expect(glance.y).toBeGreaterThanOrEqual(0);
      const mark = eventMarkBox({ screenWidth: size.width, screenHeight: size.height, safe });
      const chips = clubChipBox({ screenWidth: size.width, screenHeight: size.height, safe });
      const sheetTop = size.height - 8 - chrome.actionHeight - 12 - chrome.coachPeek;
      expect(mark.h, `${size.width} mark`).toBe(56);
      expect(mark.y + mark.h, `${size.width} coach`).toBeLessThanOrEqual(sheetTop);
      expect(mark.y + mark.h, `${size.width} chips`).toBeLessThanOrEqual(chips.y);
      expect(boxesOverlap(mark, chips), `${size.width} chips`).toBe(false);
      expect(boxesOverlap(mark, glance), `${size.width} glance`).toBe(false);
      expect(boxesOverlap(mark, dock), `${size.width} dock`).toBe(false);
    }
    expect(read('../app/play.tsx')).toContain('liveMark && !sheetOpen');
    expect(read('../src/events/live-mark.ts')).toContain("You're only watching");
    expect(read('../app/event/[code]/glance.tsx')).toContain('getCurrentPositionAsync');
    expect(read('../app/event/[code]/glance.tsx')).toContain('glance?.finished');
  });

  it('pages the TV under the top five and holds contest winners for the final board', () => {
    const rows = Array.from({ length: 14 }, (_, index) => ({
      key: `t${index}`,
      groupId: `t${index}`,
      playerId: null,
      name: `T${index}`,
      thru: 4,
      gross: 16,
      toPar: index,
      rank: index + 1,
      waitlist: false,
      startingHole: 1,
      holes: Array.from({ length: 18 }, (_, hole) => (hole < 4 ? 4 : null)),
      mulligansUsed: 0,
      mulliganCap: 0,
    }));
    const first = tvLines(rows, 0);
    const next = tvLines(rows, 1);
    expect(first.pinned).toHaveLength(5);
    expect(first.spinning).toHaveLength(TV_PAGE);
    expect(next.spinning[0]?.key).not.toBe(first.spinning[0]?.key);
    expect(next.pinned.map((row) => row.key)).toEqual(first.pinned.map((row) => row.key));
    expect(boardIsFinal(rows)).toBe(false);
    const done = rows.map((row) => ({ ...row, thru: 18 }));
    expect(boardIsFinal(done)).toBe(true);
    expect(COUNTBACK_NOTE).toContain('holes 10');
    expect(read('../app/event/[code]/tv.tsx')).toContain('lined.final');
    expect(read('../src/events/web-board.tsx')).not.toContain('SPONSOR_MENU');
    expect(read('../src/events/ui.tsx')).toContain('COUNTBACK_NOTE');
    expect(read('../src/events/web-board.tsx')).toContain('COUNTBACK_NOTE');
    const late = { ...done[0]!, key: 'late', groupId: 'late', name: 'Late', thru: 0, rank: null, holes: Array.from({ length: 18 }, () => null) };
    expect(boardIsFinal([...done, late])).toBe(true);
    for (const [width, height] of [[1280, 720], [1920, 1080], [3840, 2160]] as const) {
      const fit = tvBoardMetrics(width, height);
      expect(fit.rows).toBe(5 + TV_PAGE);
      expect(fit.pad * 2 + fit.header + fit.row * fit.rows, `${width}x${height}`).toBeLessThanOrEqual(height);
    }
  });

  it('prints a shared place as T1 when the back nine does not split it', () => {
    const pars = Array.from({ length: 18 }, () => 4);
    const group = (id: string, name: string) => ({ id, name, players: [], waitlist: false, startingHole: 1, startWave: 'A' as const });
    const shot = (groupId: string, hole: number, strokes: number) => ({
      id: `${groupId}-${hole}`,
      groupId,
      playerId: 'p',
      hole,
      strokes,
      clientSeq: 1,
      idempotencyKey: `tie-${groupId}-${hole}`,
      source: 'guest' as const,
      writtenAt: '2027-05-23T00:00:00.000Z',
    });
    const tied = leaderboard({
      format: 'scramble',
      pars,
      groups: [group('a', 'A'), group('b', 'B')],
      scores: [1, 2].flatMap((id) => pars.map((_, index) => shot(id === 1 ? 'a' : 'b', index + 1, 4))),
      tiebreak: 'back-nine',
    });
    expect(tied.map((row) => row.rank)).toEqual([1, 1]);
    expect(rankLabel(1, tied)).toBe('T1');
    const splitScores = pars.map((_, index) => shot('b', index + 1, index === 17 ? 5 : 4));
    const split = leaderboard({
      format: 'scramble',
      pars,
      groups: [group('a', 'A'), group('b', 'B')],
      scores: [...pars.map((_, index) => shot('a', index + 1, 4)), ...splitScores],
      tiebreak: 'back-nine',
    });
    expect(split.find((row) => row.groupId === 'a')?.rank).toBe(1);
    expect(split.find((row) => row.groupId === 'b')?.rank).toBe(2);
    expect(rankLabel(1, split)).toBe('1');
  });
});
