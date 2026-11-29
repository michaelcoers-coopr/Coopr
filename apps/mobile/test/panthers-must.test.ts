import { describe, expect, it } from 'vitest';
import { auburnHoleCard, auburnHoleCards } from '../src/events/auburn-card';
import { cartGlance } from '../src/events/glance';
import { adviceLine } from '../src/clubs/starter';
import { mulliganLine } from '../src/events/mulligans';
import { nextShotgunHole } from '../src/events/shotgun';
import { shotgunStarts } from '../src/events/starts';
import { eventStamp } from '../src/events/stamp';
import { createEventStore } from '../src/events/store';
import { parseRosterCsv } from '../src/events/teams-csv';
import { DEMO_ORGANIZER_TOKEN } from '../src/events/types';

function store() {
  let n = 11;
  return createEventStore({
    now: () => '2026-06-14T15:00:00.000Z',
    rng: () => {
      n = (n * 48271) % 2147483647;
      return n / 2147483647;
    },
  });
}

function roster(count: number): string {
  const lines = ['Team,P1 Name,P2 Name,P3 Name,P4 Name,Email,Handicap'];
  for (let index = 1; index <= count; index += 1) {
    lines.push(`Team ${index},Golfer ${index}A,Golfer ${index}B,Golfer ${index}C,Golfer ${index}D,hidden${index}@example.com,12`);
  }
  return lines.join('\n');
}

describe('Panthers Golf Classic must list', () => {
  it('assigns 1A through 18B and starts each team from that hole', () => {
    const slots = shotgunStarts(36);
    expect(slots).toHaveLength(36);
    expect(slots[0]).toEqual({ hole: 1, wave: 'A', label: '1A' });
    expect(slots[17]).toEqual({ hole: 18, wave: 'A', label: '18A' });
    expect(slots[18]).toEqual({ hole: 1, wave: 'B', label: '1B' });
    expect(slots[35]).toEqual({ hole: 18, wave: 'B', label: '18B' });
    expect(new Set(slots.map((slot) => slot.label)).size).toBe(36);
    expect(nextShotgunHole(18, 10, 'next')).toBe(1);
    expect(nextShotgunHole(9, 10, 'next')).toBeNull();
    const events = store();
    events.ensureDemo();
    const sample = events.organizerView('SAMPLE', DEMO_ORGANIZER_TOKEN);
    if ('ok' in sample) throw new Error(sample.error);
    expect(sample.groups.filter((group) => group.waitlist)).toHaveLength(0);
    expect(sample.groups).toHaveLength(36);
    expect(sample.rows.some((row) => row.waitlist)).toBe(false);
    expect(sample.groups[0]?.startingHole).toBe(1);
    expect(sample.groups[0]?.startWave).toBe('A');
    expect(sample.groups[18]?.startWave).toBe('B');
    expect(sample.groups[18]?.startingHole).toBe(1);
  });

  it('stamps the name, the Sunday, and the 7:30 AM shotgun', () => {
    const line = eventStamp({ name: 'Panthers Golf Classic', date: '2027-05-23', startTime: '07:30', startStyle: 'modified-shotgun' });
    expect(line).toBe('Panthers Golf Classic · Sun May 23 2027 · 7:30 AM shotgun');
    const events = store();
    const board = events.ensureDemo();
    expect(eventStamp(board)).toBe(line);
  });

  it('puts the team score, to par, and place on one cart glance', () => {
    const events = store();
    const board = events.ensureDemo();
    const team = board.groups[0];
    if (!team) throw new Error('team');
    const glance = cartGlance(board, team.id, eventStamp(board));
    expect(glance.team).toBe('Sample Team A');
    expect(glance.start).toBe('1A');
    expect(glance.gross).toBe(16);
    expect(glance.toPar).toBe('+1');
    expect(glance.rank).toBe('2');
    expect(glance.boardLabel).toBe('Leaderboard');
  });

  it('lists check-in and the scorer who claimed the team', () => {
    const events = store();
    const made = events.create({
      name: 'Desk',
      charityName: 'Panthers',
      date: '2027-05-23',
      format: 'scramble',
      startStyle: 'shotgun',
      groups: [{ name: 'River Cats', players: [{ name: 'Casey', role: 'scorer' }, { name: 'Quinn', role: 'viewer' }] }],
    });
    if (!made.ok) throw new Error(made.error);
    const group = made.event.groups[0];
    const scorer = group?.players[0];
    if (!group || !scorer) throw new Error('group');
    const joined = events.join(made.event.code, { groupId: group.id, playerId: scorer.id, playerName: 'Casey' });
    if (!joined.ok) throw new Error(joined.error);
    const checked = events.update(made.event.code, made.organizerToken, { checkIn: { groupId: group.id, in: true } });
    if (!checked.ok) throw new Error(checked.error);
    const row = checked.event.groups[0];
    expect(row?.checkedIn).toBe(true);
    expect(row?.players.find((player) => player.role === 'scorer' && player.claimed)?.name).toBe('Casey');
    expect(JSON.stringify(checked.event)).not.toMatch(/@/);
  });

  it('maps Jotform P1–P4 and a Teammates column, and drops email and handicap', () => {
    const jot = parseRosterCsv('Team,P1 Name,P2 Name,Email,Handicap\nRiver Cats,Casey,Quinn,casey@example.com,8');
    if (!jot.ok) throw new Error(jot.error);
    expect(jot.teams[0]).toEqual({ name: 'River Cats', players: ['Casey', 'Quinn'] });
    const sheet = parseRosterCsv('Name,Teammates,Email\nCasey,Quinn; Riley and Avery,casey@example.com');
    if (!sheet.ok) throw new Error(sheet.error);
    expect(sheet.teams[0]?.players).toEqual(['Casey', 'Quinn', 'Riley', 'Avery']);
    expect(JSON.stringify(sheet.teams)).not.toMatch(/@|handicap/i);
    const events = store();
    const made = events.create({ name: 'Import', charityName: 'Panthers', date: '2027-05-23', format: 'scramble', startStyle: 'shotgun', groups: [{ name: 'Open', players: [{ name: 'Open', role: 'scorer' }] }] });
    if (!made.ok) throw new Error(made.error);
    const imported = events.importTeams(made.event.code, made.organizerToken, roster(36));
    if (!imported.ok) throw new Error(imported.error);
    expect(imported.teams).toBe(36);
    expect(imported.event.groups[0]?.startingHole).toBe(1);
    expect(imported.event.groups[0]?.startWave).toBe('A');
    expect(imported.event.groups[35]?.startingHole).toBe(18);
    expect(imported.event.groups[35]?.startWave).toBe('B');
    expect(JSON.stringify(imported.event.groups)).not.toMatch(/@/);
    const edited = events.update(made.event.code, made.organizerToken, { starts: [{ groupId: imported.event.groups[0]?.id, hole: 7 }] });
    if (!edited.ok) throw new Error(edited.error);
    expect(edited.event.groups[0]?.startingHole).toBe(7);
  });

  it('uses only the published Auburn card and hedges map water', () => {
    const cards = auburnHoleCards();
    expect(cards).toHaveLength(18);
    expect(cards.reduce((sum, hole) => sum + (hole.par ?? 0), 0)).toBe(71);
    const first = auburnHoleCard(1);
    expect(first?.blue).toBeGreaterThan(0);
    expect(first?.white).toBeGreaterThan(0);
    expect(first?.gold).toBeGreaterThan(0);
    expect(first?.teeNote).toMatch(/committee has not named the tees/);
    expect(first?.layupNote).toMatch(/yardage you still have/);
    expect(JSON.stringify(cards)).not.toMatch(/bunker carry|pro tip/i);
    const water = cards.filter((hole) => hole.waterNote).map((hole) => hole.hole);
    expect(water).toEqual([9, 16, 18]);
    expect(water.length).toBeGreaterThan(0);
    for (const hole of cards) {
      if (hole.waterNote) expect(hole.waterNote).toMatch(/Map data/);
    }
  });

  it('locks contest winners the organizer entered and does not invent holes', () => {
    const events = store();
    const made = events.create({ name: 'Awards', charityName: 'Panthers', date: '2027-05-23', format: 'scramble', startStyle: 'shotgun', groups: [{ name: 'River Cats', players: [{ name: 'Casey', role: 'scorer' }] }] });
    if (!made.ok) throw new Error(made.error);
    expect(made.event.contests).toEqual({ closestToPin: [], longestDrive: [] });
    const missing = events.update(made.event.code, made.organizerToken, { contestAward: { kind: 'closest', hole: 7, winner: 'Casey' } });
    expect(missing).toMatchObject({ ok: false, status: 400 });
    const holes = events.update(made.event.code, made.organizerToken, { closestToPin: [7], longestDrive: [18] });
    if (!holes.ok) throw new Error(holes.error);
    const saved = events.update(made.event.code, made.organizerToken, { contestAward: { kind: 'closest', hole: 7, winner: 'Casey' } });
    if (!saved.ok) throw new Error(saved.error);
    const driveWinner = events.update(made.event.code, made.organizerToken, { contestAward: { kind: 'drive', hole: 18, winner: 'Quinn' } });
    if (!driveWinner.ok) throw new Error(driveWinner.error);
    expect(driveWinner.event.contestAwards).toEqual([
      { kind: 'closest', hole: 7, winner: 'Casey' },
      { kind: 'drive', hole: 18, winner: 'Quinn' },
    ]);
    const locked = events.update(made.event.code, made.organizerToken, { lockContests: true });
    if (!locked.ok) throw new Error(locked.error);
    expect(locked.event.contestsLocked).toBe(true);
    const after = events.update(made.event.code, made.organizerToken, { contestAward: { kind: 'drive', hole: 18, winner: 'Riley' } });
    expect(after).toMatchObject({ ok: false, status: 409 });
  });

  it('keeps logo placeholders and says 4 mulligans per team', () => {
    const events = store();
    const board = events.ensureDemo();
    expect(board.logos.every((logo) => logo.dataUrl.startsWith('data:image/svg+xml'))).toBe(true);
    expect(board.mulliganMax).toBe(4);
    expect(board.mulliganScope).toBe('team');
    const note = mulliganLine({ name: 'Panthers Golf Classic', mulliganMax: 4, mulliganScope: 'team' });
    expect(note).toBe('Panthers Golf Classic is 4 mulligans per team.');
    const manage = require('node:fs').readFileSync(new URL('../app/event/manage.tsx', import.meta.url), 'utf8') as string;
    const fresh = require('node:fs').readFileSync(new URL('../app/event/new.tsx', import.meta.url), 'utf8') as string;
    expect(manage).toContain('mulliganLine(');
    expect(fresh).toContain('mulliganLine(');
    expect(manage).not.toContain('Panthers Golf Classic is 4 mulligans per team. Not 2 per player.');
    expect(adviceLine).toBeTypeOf('function');
  });
});
