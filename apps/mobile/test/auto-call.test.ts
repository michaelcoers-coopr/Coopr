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
    expect(settled.speak).toBe('148 yards. 7 iron. Green center.');
    const same = advanceAutoCall(
      settled.state,
      input({ hole: 4, pick: approach, source: 'GPS', gpsYards: 147, gpsAt: 28_200, now: 28_200 }),
    );
    expect(same.speak).toBeNull();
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

  it('retries a line that was cancelled before it started, and does not repeat one that started', () => {
    const first = advanceAutoCall(emptyAutoCall(), input({ hole: 1 }));
    expect(first.speak).toBeTruthy();
    const waiting = advanceAutoCall(first.state, input({ hole: 1, now: 10_400, started: false, inFlight: true }));
    expect(waiting.speak).toBeNull();
    const lost = advanceAutoCall(waiting.state, input({ hole: 1, now: 12_500, started: false, inFlight: false }));
    expect(lost.speak).toBe(first.speak);
    const again = advanceAutoCall(lost.state, input({ hole: 1, now: 14_600, started: false, inFlight: false }));
    expect(again.speak).toBeNull();
    expect(again.state.failed).toBe(true);
    const started = advanceAutoCall(first.state, input({ hole: 1, now: 10_800, started: true }));
    expect(started.speak).toBeNull();
  });

  it('leads with the distance on screen, not the club stock yardage', () => {
    const driver = { label: 'Driver', yards: 180, aim: 'Wide fairway', fromTee: true };
    const auburn = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 2, pick: driver, screenYards: 380, tee: 'white' }),
    );
    expect(auburn.speak).toBe('380 yards. Driver comes up short.');
    expect(auburn.speak).not.toMatch(/Green center|Wide fairway/);
    expect(auburn.speak).not.toMatch(/^180 yards/);
    const cedars = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 2, pick: { ...driver, aim: 'Green center' }, screenYards: 195, tee: 'white' }),
    );
    expect(cedars.speak).toBe('195 yards. Driver comes up short.');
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
    expect(line).toBe(shown + ' yards. Driver comes up short.');
    expect(line).not.toMatch(/Green center|Wide fairway/);
    expect(displayAim(pick, shown)).toBe('Comes up short');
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
    expect(settled.speak).toContain('7 iron');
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
