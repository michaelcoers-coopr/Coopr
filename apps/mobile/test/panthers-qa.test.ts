import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { holeOverlay, ringCentroid } from '@coopr/engine';
import { loadPlayCourse } from '../src/courses/pick';
import { auburnHoleCard } from '../src/events/auburn-card';
import { cartGlance, glanceAboveFold } from '../src/events/glance';
import { glanceGreenYards } from '../src/events/green';
import { mulliganLine } from '../src/events/mulligans';
import { contestWinnerLines } from '../src/events/scoring';
import { currentPlayingHole } from '../src/events/shotgun';
import { duplicateStartLabels, nextOpenStart } from '../src/events/starts';
import { eventStamp } from '../src/events/stamp';
import { createEventStore } from '../src/events/store';
import { parseRosterCsv, publicPlayerName } from '../src/events/teams-csv';
import { sampleLogo } from '../src/events/demo';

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

  it('H3 returns estimated front center back on the hole and blank off it', () => {
    const pilot = loadPlayCourse('auburn-golf-course');
    const ring = holeOverlay(pilot.features, pilot.record.scorecard, 1).green?.rings[0];
    const here = ring ? ringCentroid(ring) : null;
    expect(here).not.toBeNull();
    const on = glanceGreenYards('auburn-golf-course', 1, here);
    expect(on?.estimated).toBe(true);
    expect(on?.front).toEqual(expect.any(Number));
    expect(on?.center).toEqual(expect.any(Number));
    expect(on?.back).toEqual(expect.any(Number));
    expect(glanceGreenYards('auburn-golf-course', 1, { lat: 47.6062, lon: -122.3321 })).toBeNull();
    const other = holeOverlay(pilot.features, pilot.record.scorecard, 10).green?.rings[0];
    const away = other ? ringCentroid(other) : null;
    expect(glanceGreenYards('auburn-golf-course', 1, away)).toBeNull();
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
    expect(read('../src/events/web-board.tsx')).toContain('Two teams share');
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
});
