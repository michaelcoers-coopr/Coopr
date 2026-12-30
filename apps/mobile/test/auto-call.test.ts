import { describe, expect, it } from 'vitest';
import {
  advanceAutoCall,
  emptyAutoCall,
  displayAim,
  shortCall,
  type AutoCallInput,
  type ShotPick,
} from '../src/speech/auto-call';

const tee: ShotPick = { label: 'Driver', yards: 412, aim: 'Wide fairway', fromTee: true };
const approach: ShotPick = { label: '7 iron', yards: 148, aim: 'Green center', fromTee: false };

function input(partial: Partial<AutoCallInput> & Pick<AutoCallInput, 'hole'>): AutoCallInput {
  return {
    pick: tee,
    source: 'Card',
    gpsYards: null,
    gpsAt: null,
    screenYards: partial.screenYards ?? partial.pick?.yards ?? tee.yards,
    tee: 'white',
    now: 10_000,
    muted: false,
    started: true,
    inFlight: false,
    failed: false,
    ...partial,
  };
}

describe('automatic caddie call', () => {
  it('speaks a short tee plan when a hole opens without GPS', () => {
    const first = advanceAutoCall(emptyAutoCall(), input({ hole: 1 }));
    expect(first.speak).toBe('412 yards. Driver. This shot.');
    expect(shortCall(tee, 412)).toBe(first.speak);
    const again = advanceAutoCall(first.state, input({ hole: 1, now: 10_400 }));
    expect(again.speak).toBeNull();
  });

  it('does not repeat the same call or speak while muted', () => {
    const first = advanceAutoCall(emptyAutoCall(), input({ hole: 3 }));
    expect(advanceAutoCall(first.state, input({ hole: 3, now: 11_000 })).speak).toBeNull();
    const muted = advanceAutoCall(first.state, input({ hole: 3, muted: true, now: 11_400 }));
    expect(muted.speak).toBeNull();
    expect(muted.stop).toBe(true);
  });

  it('stops the old call on a hole change and speaks the new tee plan', () => {
    const first = advanceAutoCall(emptyAutoCall(), input({ hole: 1 }));
    const next = advanceAutoCall(first.state, input({ hole: 2, pick: { ...tee, yards: 388 }, now: 12_000 }));
    expect(next.stop).toBe(true);
    expect(next.speak).toBe('388 yards. Driver. This shot.');
  });

  it('waits for GPS to settle, then speaks a changed call from the new position', () => {
    let state = advanceAutoCall(emptyAutoCall(), input({ hole: 4 })).state;
    const moving = advanceAutoCall(
      state,
      input({ hole: 4, pick: approach, source: 'GPS', gpsYards: 160, gpsAt: 20_000, now: 20_000 }),
    );
    expect(moving.speak).toBeNull();
    state = moving.state;
    const wobble = advanceAutoCall(
      state,
      input({ hole: 4, pick: approach, source: 'GPS', gpsYards: 161, gpsAt: 20_400, now: 20_400 }),
    );
    expect(wobble.speak).toBeNull();
    const jumped = advanceAutoCall(
      wobble.state,
      input({ hole: 4, pick: approach, source: 'GPS', gpsYards: 148, gpsAt: 23_000, now: 23_000 }),
    );
    expect(jumped.speak).toBeNull();
    const settled = advanceAutoCall(
      jumped.state,
      input({ hole: 4, pick: approach, source: 'GPS', gpsYards: 148, gpsAt: 25_600, now: 25_600 }),
    );
    expect(settled.speak).toBeNull();
    const same = advanceAutoCall(
      settled.state,
      input({ hole: 4, pick: approach, source: 'GPS', gpsYards: 147, gpsAt: 28_200, now: 28_200 }),
    );
    expect(same.speak).toBeNull();
  });

  it('speaks the settled GPS call once when the hole opens on GPS', () => {
    const moving = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 4, pick: approach, source: 'GPS', gpsYards: 160, gpsAt: 20_000, screenYards: 160, now: 20_000 }),
    );
    expect(moving.speak).toBeNull();
    const jumped = advanceAutoCall(
      moving.state,
      input({ hole: 4, pick: approach, source: 'GPS', gpsYards: 148, gpsAt: 22_600, screenYards: 148, now: 22_600 }),
    );
    expect(jumped.speak).toBeNull();
    const settled = advanceAutoCall(
      jumped.state,
      input({ hole: 4, pick: approach, source: 'GPS', gpsYards: 148, gpsAt: 25_200, screenYards: 148, now: 25_200 }),
    );
    expect(settled.speak).toBe('148 yards. 7 iron. Green center.');
    const again = advanceAutoCall(
      settled.state,
      input({ hole: 4, pick: approach, source: 'GPS', gpsYards: 147, gpsAt: 27_800, screenYards: 147, now: 27_800, started: true }),
    );
    expect(again.speak).toBeNull();
  });

  it('does not speak a stale or missing GPS fix, and does not fall back to an old tee plan', () => {
    const opened = advanceAutoCall(emptyAutoCall(), input({ hole: 5 }));
    const stale = advanceAutoCall(
      opened.state,
      input({
        hole: 5,
        pick: approach,
        source: 'GPS',
        gpsYards: 150,
        gpsAt: 1_000,
        now: 40_000,
      }),
    );
    expect(stale.speak).toBeNull();
    const missing = advanceAutoCall(
      opened.state,
      input({ hole: 5, pick: { ...tee, fromTee: true }, source: 'Card', now: 41_000 }),
    );
    expect(missing.speak).toBeNull();
  });

  it('speaks a manual screen distance and does not invent a GPS position', () => {
    const shot = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 6, pick: approach, source: 'Manual', screenYards: 148 }),
    );
    expect(shot.speak).toBe('148 yards. 7 iron. Green center.');
    const missing = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 6, pick: approach, source: 'GPS', screenYards: null, gpsYards: null }),
    );
    expect(missing.speak).toBeNull();
  });

  it('retries a line that failed before it started, and does not repeat a cancel or a line that started', () => {
    const first = advanceAutoCall(emptyAutoCall(), input({ hole: 1 }));
    expect(first.speak).toBeTruthy();
    const key = first.state.pendingKey;
    const waiting = advanceAutoCall(first.state, input({ hole: 1, now: 10_400, started: false, inFlight: true }));
    expect(waiting.speak).toBeNull();
    const cancelled = advanceAutoCall(
      waiting.state,
      input({ hole: 1, now: 10_800, started: false, inFlight: false, outcome: 'cancelled-before-start', outcomeKey: key }),
    );
    expect(cancelled.speak).toBeNull();
    const failed = advanceAutoCall(
      first.state,
      input({ hole: 1, now: 12_500, started: false, inFlight: false, outcome: 'failed-before-start', outcomeKey: key }),
    );
    expect(failed.speak).toBe(first.speak);
    const again = advanceAutoCall(
      failed.state,
      input({ hole: 1, now: 14_600, started: false, inFlight: false, outcome: 'failed-before-start', outcomeKey: key }),
    );
    expect(again.speak).toBeNull();
    expect(again.state.failed).toBe(true);
    const started = advanceAutoCall(first.state, input({ hole: 1, now: 10_800, started: true }));
    expect(started.speak).toBeNull();
    const later = advanceAutoCall(again.state, input({ hole: 2, pick: { ...tee, yards: 388 }, screenYards: 388, now: 15_000 }));
    expect(later.speak).toMatch(/^388 yards\./);
  });

  it('leads with the distance on screen, not the club stock yardage', () => {
    const driver = { label: 'Driver', yards: 180, aim: 'Wide fairway', fromTee: true, metric: 'total' as const };
    const auburn = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 2, pick: driver, screenYards: 380, tee: 'white', par: 4, atTee: true }),
    );
    expect(auburn.speak).toBe('380 yards. Driver off the tee.');
    expect(auburn.speak).not.toMatch(/comes up short|Green center|Wide fairway/);
    expect(auburn.speak).not.toMatch(/^180 yards/);
    const cedars = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 2, pick: { ...driver, aim: 'Green center' }, screenYards: 195, tee: 'white', par: 4, atTee: true }),
    );
    expect(cedars.speak).toBe('195 yards. Driver comes up about 15 short.');
    expect(cedars.speak).not.toMatch(/Green center/);
    expect(cedars.speak).not.toMatch(/^180 yards/);
  });

  it('announces a tee change and a club change even when club distances are close', () => {
    const first = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 2, pick: { label: 'Driver', yards: 180, aim: 'Wide fairway', fromTee: true }, screenYards: 380, tee: 'white' }),
    );
    const tee = advanceAutoCall(
      first.state,
      input({
        hole: 2,
        pick: { label: 'Driver', yards: 180, aim: 'Wide fairway', fromTee: true },
        screenYards: 365,
        tee: 'blue',
        now: 11_000,
        started: true,
      }),
    );
    expect(tee.speak).toMatch(/^365 yards\./);
    const club = advanceAutoCall(
      tee.state,
      input({
        hole: 2,
        pick: { label: '3 wood', yards: 175, aim: 'Wide fairway', fromTee: true },
        screenYards: 365,
        tee: 'blue',
        now: 12_000,
        started: true,
      }),
    );
    expect(club.speak).toContain('3 wood');
  });

  it('refreshes the tee call after a bag distance change', () => {
    const first = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 1, pick: { label: 'Driver', yards: 180, aim: 'Wide fairway', fromTee: true }, screenYards: 412, tee: 'white' }),
    );
    const bag = advanceAutoCall(
      first.state,
      input({
        hole: 1,
        pick: { label: '3 wood', yards: 215, aim: 'Wide fairway', fromTee: true },
        screenYards: 412,
        tee: 'white',
        now: 11_000,
        started: true,
      }),
    );
    expect(bag.speak).toContain('3 wood');
  });

  it('speaks the new hole once after mute, hole change, and unmute, and does not repeat an already spoken shot', () => {
    let state = advanceAutoCall(emptyAutoCall(), input({ hole: 1, screenYards: 412, tee: 'white' })).state;
    state = advanceAutoCall(state, input({ hole: 1, muted: true, screenYards: 412, tee: 'white', started: true })).state;
    state = advanceAutoCall(state, input({ hole: 2, muted: true, pick: { ...tee, yards: 388 }, screenYards: 388, tee: 'white' })).state;
    const unmuted = advanceAutoCall(state, input({ hole: 2, pick: { ...tee, yards: 388 }, screenYards: 388, tee: 'white', now: 12_000 }));
    expect(unmuted.speak).toMatch(/^388 yards\./);
    const again = advanceAutoCall(unmuted.state, input({ hole: 2, pick: { ...tee, yards: 388 }, screenYards: 388, tee: 'white', now: 12_400, started: true }));
    expect(again.speak).toBeNull();
    const muteSame = advanceAutoCall(again.state, input({ hole: 2, muted: true, pick: { ...tee, yards: 388 }, screenYards: 388, tee: 'white', started: true }));
    const unmuteSame = advanceAutoCall(muteSame.state, input({ hole: 2, pick: { ...tee, yards: 388 }, screenYards: 388, tee: 'white', now: 13_000, started: true }));
    expect(unmuteSame.speak).toBeNull();
  });

  it.each([1, 5, 13, 16, 17])('says a club %s yards short comes up short and does not claim the green', (gap) => {
    const shown = 180 + gap;
    const pick = { label: 'Driver', yards: 180, aim: 'Green center', fromTee: true };
    const line = shortCall(pick, shown);
    if (gap <= 16) {
      expect(line).toBe(shown + ' yards. Driver comes up short.');
      expect(displayAim(pick, shown)).toBe('Comes up short');
    } else {
      expect(line).toBe(shown + ' yards. Driver.');
      expect(line).not.toMatch(/comes up short/);
      expect(displayAim(pick, shown)).toBe('This shot');
    }
    expect(line).not.toMatch(/Green center|Wide fairway/);
  });

  it.each([
    [1, '181 yards. Driver comes up about 1 short.', 'Comes up about 1 short'],
    [5, '185 yards. Driver comes up about 5 short.', 'Comes up about 5 short'],
    [13, '193 yards. Driver comes up about 13 short.', 'Comes up about 13 short'],
    [15, '195 yards. Driver comes up about 15 short.', 'Comes up about 15 short'],
    [16, '196 yards. Driver comes up about 16 short.', 'Comes up about 16 short'],
    [17, '197 yards. Driver comes up about 17 short.', 'Comes up about 17 short'],
    [37, '217 yards. Driver comes up about 37 short.', 'Comes up about 37 short'],
  ] as const)('says a par 3 tee shot %s yards short with the stored gap', (gap, line, aim) => {
    const pick = { label: 'Driver', yards: 180, aim: 'Green center', fromTee: true, metric: 'total' as const };
    const facts = { par: 3, atTee: true };
    expect(shortCall(pick, 180 + gap, facts)).toBe(line);
    expect(displayAim(pick, 180 + gap, facts)).toBe(aim);
    expect(shortCall(pick, 180 + gap, facts)).not.toMatch(/Green center|Wide fairway|off the tee|move it up/);
  });

  it('keeps a carry gap labeled as carry', () => {
    const pick = { label: 'Driver', yards: 180, aim: 'Green center', fromTee: true, metric: 'carry' as const };
    expect(shortCall(pick, 195, { par: 3, atTee: true })).toBe('195 yards. Driver carry comes up about 15 short.');
    expect(displayAim(pick, 195, { par: 3, atTee: true })).toBe('Carry comes up about 15 short');
  });

  it('uses a positioning line on par 4 and par 5 tee shots', () => {
    const driver = { label: 'Driver', yards: 180, aim: 'Wide fairway', fromTee: true, metric: 'total' as const };
    expect(shortCall(driver, 380, { par: 4, atTee: true })).toBe('380 yards. Driver off the tee.');
    expect(displayAim(driver, 380, { par: 4, atTee: true })).toBe('Off the tee');
    expect(shortCall(driver, 510, { par: 5, atTee: true })).toBe('510 yards. Driver off the tee.');
    expect(displayAim(driver, 510, { par: 5, atTee: true })).toBe('Off the tee');
    expect(shortCall(driver, 380, { par: 4, atTee: true })).not.toMatch(/comes up short|Wide fairway|Green center/);
  });

  it('uses a positioning line on a long second shot and a reachable line on an approach', () => {
    const wood = { label: '3 wood', yards: 190, aim: 'Wide fairway', fromTee: false, metric: 'total' as const };
    expect(shortCall(wood, 240, { par: 4, atTee: false })).toBe('240 yards. 3 wood to move it up.');
    expect(displayAim(wood, 240, { par: 4, atTee: false })).toBe('Move it up');
    const approach = { label: '8 iron', yards: 140, aim: 'Green center', fromTee: false, metric: 'total' as const };
    expect(shortCall(approach, 135, { par: 4, atTee: false })).toBe('135 yards. 8 iron. Green center.');
    expect(displayAim(approach, 135, { par: 4, atTee: false })).toBe('Green center');
    const reachable = { label: '7 iron', yards: 150, aim: 'Green center', fromTee: false, metric: 'total' as const };
    expect(shortCall(reachable, 158, { par: 4, atTee: false })).toBe('158 yards. 7 iron comes up about 8 short.');
    expect(displayAim(reachable, 158, { par: 4, atTee: false })).toBe('Comes up about 8 short');
  });

  it('does not give a shortfall number when the club distance or its type is missing', () => {
    const missing = { label: 'Driver', yards: 0, aim: 'Green center', fromTee: true };
    expect(shortCall(missing, 195, { par: 3, atTee: true })).toBe('195 yards. Driver.');
    expect(shortCall(missing, 195, { par: 3, atTee: true })).not.toMatch(/\d+ short|Green center/);
    expect(displayAim(missing, 195, { par: 3, atTee: true })).toBe('This shot');
    const unclear = { label: 'Driver', yards: 180, aim: 'Green center', fromTee: true };
    expect(shortCall(unclear, 195, { par: 3, atTee: true })).toBe('195 yards. Driver comes up short.');
    expect(shortCall(unclear, 195, { par: 3, atTee: true })).not.toMatch(/about \d+/);
    const unknown = { label: 'Driver', yards: 180, aim: 'Wide fairway', fromTee: true, metric: 'total' as const };
    expect(shortCall(unknown, 380)).toBe('380 yards. Driver.');
    expect(shortCall(unknown, 380)).not.toMatch(/comes up short|off the tee|Wide fairway|Green center/);
  });

  it('holds a club through 138 to 142 yard jitter and announces a real club change', () => {
    const eight = { label: '8 iron', yards: 140, aim: 'Green center', fromTee: false };
    const seven = { label: '7 iron', yards: 150, aim: 'Green center', fromTee: false };
    let state = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 8, pick: eight, source: 'GPS', gpsYards: 138, gpsAt: 20_000, screenYards: 138, now: 20_000 }),
    ).state;
    state = advanceAutoCall(
      state,
      input({ hole: 8, pick: eight, source: 'GPS', gpsYards: 138, gpsAt: 22_600, screenYards: 138, now: 22_600, started: true }),
    ).state;
    const flip = advanceAutoCall(
      state,
      input({ hole: 8, pick: seven, source: 'GPS', gpsYards: 142, gpsAt: 25_200, screenYards: 142, now: 25_200, started: true }),
    );
    expect(flip.speak).toBeNull();
    const moved = advanceAutoCall(
      flip.state,
      input({ hole: 8, pick: seven, source: 'GPS', gpsYards: 150, gpsAt: 28_000, screenYards: 150, now: 28_000, started: true }),
    );
    const settled = advanceAutoCall(
      moved.state,
      input({ hole: 8, pick: seven, source: 'GPS', gpsYards: 150, gpsAt: 30_600, screenYards: 150, now: 30_600, started: true }),
    );
    expect(settled.speak).toBeNull();
  });

  it('keeps jitter quiet, speaks a 5 yard club change once, and announces a slow walk', () => {
    const eight = { label: '8 iron', yards: 140, aim: 'Green center', fromTee: false, metric: 'total' as const };
    const seven = { label: '7 iron', yards: 150, aim: 'Green center', fromTee: false, metric: 'total' as const };
    let state = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 8, pick: eight, source: 'GPS', gpsYards: 138, gpsAt: 20_000, screenYards: 138, now: 20_000 }),
    ).state;
    const opened = advanceAutoCall(
      state,
      input({ hole: 8, pick: eight, source: 'GPS', gpsYards: 138, gpsAt: 22_600, screenYards: 138, now: 22_600, started: true }),
    );
    expect(opened.speak).toBe('138 yards. 8 iron. Green center.');
    state = opened.state;

    let now = 23_000;
    for (const yards of [142, 138, 142, 138, 141, 139]) {
      now += 400;
      const jitter = advanceAutoCall(
        state,
        input({
          hole: 8,
          pick: yards >= 141 ? seven : eight,
          source: 'GPS',
          gpsYards: yards,
          gpsAt: now,
          screenYards: yards,
          now,
          started: true,
        }),
      );
      expect(jitter.speak).toBeNull();
      state = jitter.state;
    }

    const jump = advanceAutoCall(
      state,
      input({ hole: 8, pick: seven, source: 'GPS', gpsYards: 143, gpsAt: now + 400, screenYards: 143, now: now + 400, started: true }),
    );
    expect(jump.speak).toBeNull();
    const changed = advanceAutoCall(
      jump.state,
      input({ hole: 8, pick: seven, source: 'GPS', gpsYards: 143, gpsAt: now + 3_000, screenYards: 143, now: now + 3_000, started: true }),
    );
    expect(changed.speak).toBeNull();
    const again = advanceAutoCall(
      changed.state,
      input({ hole: 8, pick: seven, source: 'GPS', gpsYards: 143, gpsAt: now + 3_400, screenYards: 143, now: now + 3_400, started: true }),
    );
    expect(again.speak).toBeNull();

    state = opened.state;
    let lastSpeak = opened.speak;
    let yards = 138;
    now = 40_000;
    for (const step of [2, 1, 2, 2, 1, 2, 2]) {
      yards += step;
      now += 400;
      const pick = yards >= 145 ? seven : eight;
      const walking = advanceAutoCall(
        state,
        input({ hole: 8, pick, source: 'GPS', gpsYards: yards, gpsAt: now, screenYards: yards, now, started: true }),
      );
      expect(walking.speak).toBeNull();
      state = walking.state;
    }
    now += 2_600;
    const arrived = advanceAutoCall(
      state,
      input({ hole: 8, pick: seven, source: 'GPS', gpsYards: yards, gpsAt: now, screenYards: yards, now, started: true }),
    );
    expect(arrived.speak).toBeNull();
    expect(lastSpeak).toContain('8 iron');
    expect(arrived.state.spokenClub).toBe('8 iron');
  });

  it('asks to stop only when mute turns on, not on every muted tick', () => {
    const first = advanceAutoCall(emptyAutoCall(), input({ hole: 1 }));
    const muteOn = advanceAutoCall(first.state, input({ hole: 1, muted: true, started: true }));
    expect(muteOn.stop).toBe(true);
    const stillMuted = advanceAutoCall(muteOn.state, input({ hole: 1, muted: true, now: 10_800, started: true }));
    expect(stillMuted.stop).toBe(false);
    expect(stillMuted.speak).toBeNull();
  });
});
