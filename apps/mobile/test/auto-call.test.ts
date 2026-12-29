import { describe, expect, it } from 'vitest';
import {
  advanceAutoCall,
  emptyAutoCall,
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
    ...partial,
  };
}

describe('automatic caddie call', () => {
  it('speaks a short tee plan when a hole opens without GPS', () => {
    const first = advanceAutoCall(emptyAutoCall(), input({ hole: 1 }));
    expect(first.speak).toBe('412 yards. Driver. Wide fairway.');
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
    expect(next.speak).toBe('388 yards. Driver. Wide fairway.');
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
    const cancelled = advanceAutoCall(first.state, input({ hole: 1, now: 10_400, started: false }));
    expect(cancelled.speak).toBe(first.speak);
    const started = advanceAutoCall(cancelled.state, input({ hole: 1, now: 10_800, started: true }));
    expect(started.speak).toBeNull();
  });

  it('leads with the distance on screen, not the club stock yardage', () => {
    const driver = { label: 'Driver', yards: 180, aim: 'Wide fairway', fromTee: true };
    const auburn = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 2, pick: driver, screenYards: 380, tee: 'white' }),
    );
    expect(auburn.speak).toMatch(/^380 yards\./);
    expect(auburn.speak).toContain('Driver');
    expect(auburn.speak).toMatch(/this shot/i);
    expect(auburn.speak).not.toMatch(/^180 yards/);
    const cedars = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 2, pick: { ...driver, aim: 'Green center' }, screenYards: 195, tee: 'white' }),
    );
    expect(cedars.speak).toMatch(/^195 yards\./);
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

  it('asks to stop only when mute turns on, not on every muted tick', () => {
    const first = advanceAutoCall(emptyAutoCall(), input({ hole: 1 }));
    const muteOn = advanceAutoCall(first.state, input({ hole: 1, muted: true, started: true }));
    expect(muteOn.stop).toBe(true);
    const stillMuted = advanceAutoCall(muteOn.state, input({ hole: 1, muted: true, now: 10_800, started: true }));
    expect(stillMuted.stop).toBe(false);
    expect(stillMuted.speak).toBeNull();
  });
});
