import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { auburnCourse } from '@coopr/course';
import {
  bagNumbers,
  buildCaddieDecision,
  calculateDistance,
  starterBag,
  stockCall,
  type DistanceResult,
} from '@coopr/engine';
import { playHoleGps } from '../src/events/green';
import { AUBURN_KEY } from '../src/events/types';
import { holeLine } from '../src/events/green';
import { parseSnapshot } from '../src/device/snapshot';
import { parseRoundSave } from '../src/round-save';
import { readRoundSync, writeRound } from '../src/round-save-io';
import { advanceAutoCall, cardShotYards, emptyAutoCall, shortCall, type AutoCallInput, type ShotPick } from '../src/speech/auto-call';
import { createEventStore } from '../src/events/store';
import { serveEvent } from '../src/events/serve';
import * as client from '../src/events/client';

const here = dirname(fileURLToPath(import.meta.url));
const read = (path: string) => readFileSync(join(here, path), 'utf8');

const starter = starterBag(4);
const numbers = bagNumbers(starter.clubs, [], starter.numbers);

function cardDistance(rawYards: number, targetId: string): DistanceResult {
  const d = calculateDistance({
    context: 'holeCard',
    rawYards,
    headwindMph: null,
    elevationFeet: null,
    temperatureF: null,
    target: { id: targetId, kind: 'hole' },
    evidence: {
      raw: { source: 'card' },
      wind: { source: 'weather' },
      elevation: { source: 'terrain', targetId },
      temperature: { source: 'weather' },
    },
  });
  if ('error' in d) throw new Error(d.error);
  return d;
}

function input(partial: Partial<AutoCallInput> & Pick<AutoCallInput, 'hole'>): AutoCallInput {
  return {
    pick: { label: 'Driver', yards: 210, aim: 'Wide fairway', fromTee: true },
    source: 'Card',
    gpsYards: null,
    gpsAt: null,
    screenYards: partial.screenYards ?? 368,
    tee: 'white',
    now: 10_000,
    muted: false,
    started: true,
    inFlight: false,
    failed: false,
    ...partial,
  };
}

describe('combined Build 14 candidate', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('speaks the same club and yardage the card is showing, including the reach club pick', () => {
    const yards = auburnCourse.holes[13]!.yards.white;
    const pick = stockCall(numbers, yards, true)!;
    expect(pick.label).toBe('5 iron');
    const decision = buildCaddieDecision({
      scope: { roundId: 'r', courseId: 'auburn', hole: 14, tee: 'white', targetId: 'auburn-14', profileRevision: '1' },
      distance: cardDistance(yards, 'auburn-14'),
      metric: 'total',
      profiles: [],
      numbers,
    });
    expect(decision.pick?.label).toBe(pick.label);
    expect(decision.rawYards).toBe(yards);
    const shot: ShotPick = {
      label: decision.pick!.label,
      yards: decision.pick!.yards,
      aim: decision.pick!.aim,
      fromTee: decision.pick!.fromTee,
      metric: decision.pick!.metric,
    };
    const spoken = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 14, pick: shot, screenYards: decision.rawYards, par: 3, atTee: true }),
    );
    expect(spoken.speak).toContain(String(Math.round(decision.rawYards!)));
    expect(spoken.speak).toContain(pick.label);
    expect(shortCall(shot, decision.rawYards!, { par: 3, atTee: true })).toBe(spoken.speak);

    const shell = read('../src/hole/shell.tsx');
    expect(shell).toContain('cardShotYards(');
    expect(shell).toContain('screenYards: cardYards');
    expect(shell).toContain('gpsOn: p.gpsOn');
    expect(shell).toContain('{pick?.label ?? \'Set yards\'}');
    for (const file of ['../app/auburn/play.tsx', '../app/cedars/play.tsx']) {
      const play = read(file);
      expect(play).toContain('pick={checked.decision.pick}');
      expect(play).toContain('yardage={checked.decision.rawYards}');
      expect(play).toContain('playsLike={checked.decision.adjustedYards}');
      expect(play).toContain('gps={checked.gps && checked.decision.rawYards != null ? green : null}');
    }
  });

  it('does not speak the old hole after GPS reaches the next tee, then speaks the new hole once after Next', () => {
    const nextTee = holeLine(AUBURN_KEY, 13)[0]!;
    const onNextTee = playHoleGps(AUBURN_KEY, 12, nextTee);
    expect(onNextTee.green).toBeTruthy();
    const shortYards = onNextTee.green!.center;
    expect(shortYards).toBeLessThanOrEqual(80);
    const wedge = stockCall(numbers, shortYards, false)!;
    expect(wedge.label).toBe('LW');

    const hole12: ShotPick = { label: 'Driver', yards: 210, aim: 'Wide fairway', fromTee: true };
    const opened = advanceAutoCall(emptyAutoCall(), input({ hole: 12, pick: hole12, screenYards: 475 }));
    expect(opened.speak).toMatch(/^475 yards\. Driver/);

    const arrived = advanceAutoCall(
      opened.state,
      input({
        hole: 12,
        pick: { label: wedge.label, yards: wedge.yards, aim: 'Green center', fromTee: false },
        source: 'GPS',
        gpsYards: shortYards,
        gpsAt: 20_000,
        screenYards: shortYards,
        now: 20_000,
        started: true,
      }),
    );
    expect(arrived.speak).toBeNull();
    const settled = advanceAutoCall(
      arrived.state,
      input({
        hole: 12,
        pick: { label: wedge.label, yards: wedge.yards, aim: 'Green center', fromTee: false },
        source: 'GPS',
        gpsYards: shortYards,
        gpsAt: 22_600,
        screenYards: shortYards,
        now: 22_600,
        started: true,
      }),
    );
    expect(settled.speak).toBeNull();
    expect(settled.speak ?? '').not.toMatch(/LW|lob wedge/i);

    const next = advanceAutoCall(
      settled.state,
      input({
        hole: 13,
        pick: { label: 'Driver', yards: 210, aim: 'Wide fairway', fromTee: true },
        screenYards: 360,
        now: 23_000,
      }),
    );
    expect(next.stop).toBe(true);
    expect(next.speak).toMatch(/^360 yards\. Driver/);
    const again = advanceAutoCall(
      next.state,
      input({
        hole: 13,
        pick: { label: 'Driver', yards: 210, aim: 'Wide fairway', fromTee: true },
        screenYards: 360,
        now: 23_400,
        started: true,
      }),
    );
    expect(again.speak).toBeNull();
  });

  it('gives each hole exactly one automatic line and ignores later GPS movement', () => {
    const first = advanceAutoCall(emptyAutoCall(), input({ hole: 1, screenYards: 368 }));
    expect(first.speak).toMatch(/^368 yards\./);
    let state = first.state;
    let speaks = 1;
    for (const yards of [360, 340, 300, 220, 150, 80]) {
      const moved = advanceAutoCall(
        state,
        input({
          hole: 1,
          pick: { label: yards > 160 ? 'Driver' : '7 iron', yards: yards > 160 ? 210 : 135, aim: 'Green center', fromTee: yards > 200 },
          source: 'GPS',
          gpsYards: yards,
          gpsAt: 20_000 + yards,
          screenYards: yards,
          now: 20_000 + yards,
          started: true,
        }),
      );
      if (moved.speak) speaks += 1;
      expect(moved.speak).toBeNull();
      state = moved.state;
      const settled = advanceAutoCall(
        state,
        input({
          hole: 1,
          pick: { label: yards > 160 ? 'Driver' : '7 iron', yards: yards > 160 ? 210 : 135, aim: 'Green center', fromTee: yards > 200 },
          source: 'GPS',
          gpsYards: yards,
          gpsAt: 23_000 + yards,
          screenYards: yards,
          now: 23_000 + yards,
          started: true,
        }),
      );
      if (settled.speak) speaks += 1;
      expect(settled.speak).toBeNull();
      state = settled.state;
    }
    expect(speaks).toBe(1);

    const hole2 = advanceAutoCall(state, input({ hole: 2, screenYards: 380, now: 40_000 }));
    expect(hole2.speak).toMatch(/^380 yards\./);
    expect(advanceAutoCall(hole2.state, input({ hole: 2, screenYards: 380, now: 40_400, started: true })).speak).toBeNull();
  });

  it('opens saved rounds, scores, and landing data from the current version', async () => {
    const strokes = [4, 5, 3, ...Array(15).fill(null)];
    const auburn = parseSnapshot(JSON.stringify({
      version: 1,
      auburnOpen: { id: 'auburn-saved', hole: 3, tee: 'white', strokes },
      highCedarsOpen: { id: 'cedars-saved', hole: 2, tee: 'white', strokes, revision: 1 },
      rounds: [{
        id: 'finished-1',
        playedOn: '2026-12-01',
        courseName: 'Auburn',
        holes: [{ number: 1, par: 4, yards: 368, strokeIndex: 7, strokes: 4, putts: 2, penalties: 0, fairway: 'hit', gir: true }],
      }],
    }));
    expect(auburn.auburnOpen).toMatchObject({ id: 'auburn-saved', hole: 3, tee: 'white' });
    expect(auburn.auburnOpen?.strokes.slice(0, 3)).toEqual([4, 5, 3]);
    expect(auburn.highCedarsOpen).toMatchObject({ id: 'cedars-saved', hole: 2, tee: 'white' });
    expect(auburn.rounds[0]?.holes[0]?.strokes).toBe(4);

    const current = parseRoundSave(JSON.stringify({
      version: 1,
      unit: 'yd',
      holes: strokes,
      currentHole: 3,
      localShots: [{
        id: 'sim-pair-v1-1',
        clubId: 'mint',
        clubLabel: 'Mint',
        environment: 'simulator',
        swingMode: 'stock',
        carry: 140,
        total: 152,
        lateralMiss: 'none',
        origin: 'csv',
        sourceApp: 'Simulator',
        capturedOn: null,
        carryLanding: { sideYds: 4, intendedCarryYds: 140 },
      }],
    }));
    expect(current?.holes.slice(0, 3)).toEqual([4, 5, 3]);
    expect(current?.localShots[0]).toMatchObject({ carry: 140, total: 152 });

    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
      key: (index: number) => [...values.keys()][index] ?? null,
      get length() { return values.size; },
    });
    expect(await writeRound(current!)).toBe(true);
    const opened = readRoundSync();
    expect(opened?.holes.slice(0, 3)).toEqual([4, 5, 3]);
    expect(opened?.localShots).toHaveLength(1);
    expect(opened?.localShots[0]?.carry).toBe(140);
  });

  it('scores an event with the app client and server from this commit', async () => {
    const server = createEventStore();
    const made = server.create({
      name: 'Fictional Combined',
      charityName: 'Example',
      date: '2027-05-23',
      format: 'stroke',
      startStyle: 'shotgun',
      groups: [{ name: 'Red', players: [{ name: 'One', role: 'scorer' }, { name: 'Two', role: 'viewer' }] }],
    });
    if (!made.ok) throw Error(made.error);
    const group = made.event.groups[0]!;
    const joined = server.join(made.event.code, { groupId: group.id, playerId: group.players[0]!.id });
    if (!joined.ok) throw Error(joined.error);
    const session = client.sessionFromJoin(made.event.code, joined)!;
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => { data.set(k, v); },
    });
    vi.stubEnv('EXPO_PUBLIC_EVENT_ORIGIN', 'https://fictional.invalid');
    client.saveSession(session);
    const post = (url: string, init: RequestInit) => serveEvent(new Request(url, init), server);
    vi.stubGlobal('fetch', post);
    const body = {
      groupId: group.id,
      playerId: session.playerId,
      hole: 1,
      strokes: 4,
      clientSeq: 1,
      resetVersion: 0,
      idempotencyKey: 'combined-score',
    };
    const posted = await serveEvent(
      new Request('https://fictional.invalid/v1/events/' + made.event.code + '/score', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-coopr-guest': session.token },
        body: JSON.stringify(body),
      }),
      server,
    );
    expect(posted.status).toBe(200);
    expect(server.snapshot()[0]!.scores[0]).toMatchObject({ hole: 1, strokes: 4 });
    const served = await serveEvent(
      new Request('https://fictional.invalid/v1/events/' + made.event.code, { method: 'GET' }),
      server,
    );
    expect(served.status).toBe(200);
    const board = await served.json() as { event?: { code?: string } };
    expect(board.event?.code).toBe(made.event.code);
  });

  it('speaks the adjusted card club and yards, not the raw card yards', () => {
    const rawYards = 150;
    const distance = calculateDistance({
      context: 'holeCard',
      rawYards,
      now: 2_000_000,
      headwindMph: 10,
      temperatureF: 75,
      elevationFeet: 0,
      target: { id: 'adjust-card', kind: 'hole' },
      evidence: {
        raw: { source: 'card' },
        wind: { source: 'weather', observedAt: 2_000_000, targetId: 'adjust-card' },
        temperature: { source: 'weather', observedAt: 2_000_000 },
        elevation: { source: 'terrain', targetId: 'adjust-card' },
      },
    });
    if ('error' in distance) throw new Error(distance.error);
    const bag = [140, 150, 165].map((yards) => ({
      clubId: String(yards),
      label: 'Club ' + yards,
      yards,
      source: 'entered' as const,
      metric: 'carry' as const,
    }));
    const decision = buildCaddieDecision({
      scope: { roundId: 'r', courseId: 'auburn', hole: 1, tee: 'white', targetId: 'adjust-card', profileRevision: '1' },
      distance,
      metric: 'carry',
      profiles: [],
      numbers: bag,
    });
    expect(decision.rawYards).toBe(150);
    expect(decision.adjustedYards).toBe(165);
    expect(decision.pick?.label).toBe('Club 165');
    const shot: ShotPick = {
      label: decision.pick!.label,
      yards: decision.pick!.yards,
      aim: decision.pick!.aim,
      fromTee: decision.pick!.fromTee,
      metric: decision.pick!.metric,
    };
    const spoken = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 1, pick: shot, screenYards: decision.adjustedYards, par: 4, atTee: true }),
    );
    expect(spoken.speak).toContain('165 yards');
    expect(spoken.speak).toContain('Club 165');
    expect(spoken.speak).not.toMatch(/^150 yards/);
    expect(decision.pick?.reason).toContain('Estimated 165 yd');
  });

  it('corrects once when late weather changes the club, and stays quiet when only the number changes', () => {
    const first = advanceAutoCall(
      emptyAutoCall(),
      input({
        hole: 2,
        pick: { label: 'Club 150', yards: 150, aim: 'Green center', fromTee: true },
        screenYards: 150,
      }),
    );
    expect(first.speak).toMatch(/^150 yards\. Club 150/);
    const weathered = advanceAutoCall(
      first.state,
      input({
        hole: 2,
        pick: { label: 'Club 165', yards: 165, aim: 'Green center', fromTee: true },
        screenYards: 165,
        now: 10_400,
        started: true,
      }),
    );
    expect(weathered.speak).toBe('Weather has you at 165. Club 165.');
    const again = advanceAutoCall(
      weathered.state,
      input({
        hole: 2,
        pick: { label: 'Club 165', yards: 165, aim: 'Green center', fromTee: true },
        screenYards: 165,
        now: 10_800,
        started: true,
      }),
    );
    expect(again.speak).toBeNull();
    const yardsOnly = advanceAutoCall(
      first.state,
      input({
        hole: 2,
        pick: { label: 'Club 150', yards: 150, aim: 'Green center', fromTee: true },
        screenYards: 158,
        now: 10_400,
        started: true,
      }),
    );
    expect(yardsOnly.speak).toBeNull();
  });

  it('speaks the card immediately while weather is still loading', () => {
    const loading = advanceAutoCall(
      emptyAutoCall(),
      input({
        hole: 3,
        pick: { label: 'Club 150', yards: 150, aim: 'Green center', fromTee: true },
        screenYards: 150,
      }),
    );
    expect(loading.speak).toMatch(/^150 yards\. Club 150/);
  });

  it('keeps the reach reason and the conditions note together', () => {
    const rawYards = 195;
    const distance = calculateDistance({
      context: 'holeCard',
      rawYards,
      now: 2_000_000,
      headwindMph: 0,
      temperatureF: 75,
      elevationFeet: 0,
      target: { id: 'reach-card', kind: 'hole' },
      evidence: {
        raw: { source: 'card' },
        wind: { source: 'weather', observedAt: 2_000_000, targetId: 'reach-card' },
        temperature: { source: 'weather', observedAt: 2_000_000 },
        elevation: { source: 'terrain', targetId: 'reach-card' },
      },
    });
    if ('error' in distance) throw new Error(distance.error);
    const decision = buildCaddieDecision({
      scope: { roundId: 'r', courseId: 'high-cedars', hole: 2, tee: 'white', targetId: 'reach-card', profileRevision: '1' },
      distance,
      metric: 'total',
      profiles: [],
      numbers,
    });
    expect(decision.adjustedYards).toBe(195);
    expect(decision.pick?.label).toBe('Driver');
    expect(decision.pick?.reason).toContain('Gets you there, about 15 yd long. Ease off a little.');
    expect(decision.pick?.reason).toMatch(/Estimated 195 yd/);
    const shell = read('../src/hole/shell.tsx');
    expect(shell).toContain("pick?.reason ?? 'Add a distance in Bag.'");
    expect(shell).not.toMatch(/pick\?\.reason[\s\S]{0,80}numberOfLines/);
  });

  it('adds the Ask hazard sentence to plans and keeps it off the hole card and automatic line', async () => {
    const { requestTalk, PLAN_HAZARD_NOTE } = await import('../src/talk-client');
    const { buildTalkContext } = await import('@coopr/engine');
    const yards = auburnCourse.holes[0]!.yards.white;
    const decision = buildCaddieDecision({
      scope: { roundId: 'r', courseId: 'auburn', hole: 1, tee: 'white', targetId: 'auburn-1', profileRevision: '1' },
      distance: cardDistance(yards, 'auburn-1'),
      metric: 'total',
      profiles: [],
      numbers,
    });
    const context = buildTalkContext({ decision, hole: 1, par: 4, gpsYards: null });
    const ask = await requestTalk('What club should I hit?', context);
    const covered =
      ask.line.includes(PLAN_HAZARD_NOTE) ||
      /can't confirm clearance/i.test(ask.line) ||
      ask.line.includes('Check hazards separately');
    expect(covered).toBe(true);
    const spoken = shortCall(
      {
        label: decision.pick!.label,
        yards: decision.pick!.yards,
        aim: decision.pick!.aim,
        fromTee: true,
        metric: decision.pick!.metric,
      },
      yards,
      { par: 4, atTee: true },
    );
    expect(spoken).not.toContain(PLAN_HAZARD_NOTE);
    expect(spoken).not.toContain('Check hazards separately');
    expect(read('../src/hole/shell.tsx')).not.toContain(PLAN_HAZARD_NOTE);
    expect(read('../src/speech/auto-call.ts')).not.toContain(PLAN_HAZARD_NOTE);
  });

  it('speaks the same yardage and club the card is showing', () => {
    const cases = [
      { name: 'GPS on', gpsOn: true, source: 'GPS' as const, gpsCenter: 384, playsLike: null, yardage: 432, club: 'Driver', pickYards: 210 },
      { name: 'GPS off', gpsOn: false, source: 'Card' as const, gpsCenter: null, playsLike: null, yardage: 432, club: 'Driver', pickYards: 210 },
      { name: 'GPS late', gpsOn: true, source: 'Card' as const, gpsCenter: null, playsLike: null, yardage: 432, club: 'Driver', pickYards: 210, late: true },
      { name: 'GPS off this hole', gpsOn: true, gpsOffHole: true, source: 'Card' as const, gpsCenter: null, playsLike: null, yardage: 432, club: 'Driver', pickYards: 210 },
      { name: 'weather late', gpsOn: false, source: 'Card' as const, gpsCenter: null, playsLike: 147, yardage: 151, club: '6 iron', pickYards: 145 },
      { name: 'weather missing', gpsOn: false, source: 'Card' as const, gpsCenter: null, playsLike: null, yardage: 151, club: '5 iron', pickYards: 150 },
    ];
    for (const sample of cases) {
      const shown = cardShotYards({ gpsCenter: sample.gpsCenter, playsLike: sample.playsLike, yardage: sample.yardage });
      expect(shown, sample.name).toBe(sample.gpsCenter ?? sample.playsLike ?? sample.yardage);
      const pick: ShotPick = { label: sample.club, yards: sample.pickYards, aim: 'Green center', fromTee: true, metric: 'total' };
      let state = emptyAutoCall();
      let spoken: string | null = null;
      if (sample.gpsOn && sample.source === 'Card' && !sample.gpsOffHole) {
        const waiting = advanceAutoCall(state, input({
          hole: 2, pick, source: 'Card', gpsOn: true, screenYards: sample.yardage, now: 10_000,
        }));
        expect(waiting.speak, sample.name).toBeNull();
        state = waiting.state;
      }
      const at = sample.late ? 12_100 : 10_400;
      const call = advanceAutoCall(state, input({
        hole: 2,
        pick,
        source: sample.source,
        gpsOn: sample.gpsOn,
        gpsOffHole: sample.gpsOffHole,
        gpsYards: sample.gpsCenter,
        gpsAt: sample.gpsCenter != null ? at : null,
        screenYards: shown,
        now: at,
        par: 4,
        atTee: true,
      }));
      spoken = call.speak;
      expect(spoken, sample.name).toBe(shortCall(pick, shown!, { par: 4, atTee: true }));
      expect(spoken, sample.name).toContain(String(Math.round(shown!)));
      expect(spoken, sample.name).toContain(sample.club);
      const again = advanceAutoCall(call.state, input({
        hole: 2, pick, source: sample.source, gpsOn: sample.gpsOn, screenYards: shown, now: at + 400, started: true,
      }));
      expect(again.speak, sample.name).toBeNull();
    }
  });

  it('waits for GPS on this hole, then speaks the GPS card once', () => {
    const cardPick: ShotPick = { label: 'Driver', yards: 210, aim: 'Wide fairway', fromTee: true, metric: 'total' };
    const gpsPick: ShotPick = { label: 'Driver', yards: 210, aim: 'Wide fairway', fromTee: true, metric: 'total' };
    const waiting = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 2, pick: cardPick, source: 'Card', gpsOn: true, screenYards: 432, now: 10_000, par: 4, atTee: true }),
    );
    expect(waiting.speak).toBeNull();
    const gps = advanceAutoCall(
      waiting.state,
      input({
        hole: 2,
        pick: gpsPick,
        source: 'GPS',
        gpsOn: true,
        gpsYards: 384,
        gpsAt: 10_090,
        screenYards: cardShotYards({ gpsCenter: 384, yardage: 432 }),
        now: 10_090,
        par: 4,
        atTee: true,
      }),
    );
    expect(gps.speak).toBe('384 yards. Driver off the tee.');
    expect(gps.speak).not.toContain('432');
    const later = advanceAutoCall(
      gps.state,
      input({
        hole: 2,
        pick: gpsPick,
        source: 'GPS',
        gpsOn: true,
        gpsYards: 380,
        gpsAt: 10_500,
        screenYards: 380,
        now: 10_500,
        started: true,
        par: 4,
        atTee: true,
      }),
    );
    expect(later.speak).toBeNull();
  });

  it('corrects a late GPS club change once, and holds that correction for mute, Ask, score, next tee, and tap to listen', () => {
    const card: ShotPick = { label: '5 iron', yards: 150, aim: 'Green center', fromTee: true, metric: 'total' };
    const gpsClub: ShotPick = { label: '8 iron', yards: 125, aim: 'Green center', fromTee: false, metric: 'total' };
    const opened = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 8, pick: card, source: 'Card', gpsOn: true, screenYards: 151, now: 10_000, par: 3, atTee: true }),
    );
    expect(opened.speak).toBeNull();
    const timedOut = advanceAutoCall(
      opened.state,
      input({ hole: 8, pick: card, source: 'Card', gpsOn: true, screenYards: 151, now: 12_100, par: 3, atTee: true }),
    );
    expect(timedOut.speak).toMatch(/^151 yards\. 5 iron/);
    const late = {
      hole: 8,
      pick: gpsClub,
      source: 'GPS' as const,
      gpsOn: true,
      gpsYards: 126,
      gpsAt: 14_000,
      screenYards: 126,
      now: 14_000,
      started: true,
      par: 3,
      atTee: false,
    };
    const corrected = advanceAutoCall(timedOut.state, input(late));
    expect(corrected.speak).toBe('GPS has you at 126. 8 iron.');
    expect(advanceAutoCall(corrected.state, input({ ...late, now: 14_400, gpsAt: 14_400 })).speak).toBeNull();

    const yardsOnly = advanceAutoCall(
      timedOut.state,
      input({ ...late, pick: card, gpsYards: 148, screenYards: 148 }),
    );
    expect(yardsOnly.speak).toBeNull();

    expect(advanceAutoCall(timedOut.state, input({ ...late, muted: true })).speak).toBeNull();
    const askHeld = advanceAutoCall(timedOut.state, input({ ...late, askOpen: true }));
    expect(askHeld.speak).toBeNull();
    expect(advanceAutoCall(askHeld.state, input({ ...late, now: 14_800, gpsAt: 14_800 })).speak).toBe('GPS has you at 126. 8 iron.');
    expect(advanceAutoCall(timedOut.state, input({ ...late, scored: true })).speak).toBeNull();
    expect(advanceAutoCall(timedOut.state, input({ ...late, gpsOffHole: true, source: 'Card', gpsYards: null })).speak).toBeNull();
    expect(advanceAutoCall(timedOut.state, input({ ...late, listening: true })).speak).toBeNull();
    const afterListen = advanceAutoCall(
      advanceAutoCall(timedOut.state, input({ ...late, listening: true })).state,
      input({ ...late, now: 14_800, gpsAt: 14_800 }),
    );
    expect(afterListen.speak).toBe('GPS has you at 126. 8 iron.');

    const nextTee = advanceAutoCall(
      timedOut.state,
      input({ ...late, pick: { label: 'LW', yards: 54, aim: 'Green center', fromTee: false }, gpsYards: 54, screenYards: 54 }),
    );
    expect(nextTee.speak).toBeNull();
    const afterNext = advanceAutoCall(
      timedOut.state,
      input({ hole: 9, pick: card, source: 'Card', gpsOn: true, screenYards: 151, now: 14_000, par: 4, atTee: true }),
    );
    expect(afterNext.speak ?? '').not.toMatch(/GPS has you/);
  });
});
