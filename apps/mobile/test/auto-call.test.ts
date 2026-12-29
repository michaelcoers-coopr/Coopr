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
    now: 10_000,
    muted: false,
    ...partial,
  };
}

describe('automatic caddie call', () => {
  it('speaks a short tee plan when a hole opens without GPS', () => {
    const first = advanceAutoCall(emptyAutoCall(), input({ hole: 1 }));
    expect(first.speak).toBe('412 yards. Driver. Wide fairway.');
    expect(shortCall(tee)).toBe(first.speak);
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

  it('does not invent a position off the tee when GPS is missing', () => {
    const shot = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 6, pick: approach, source: 'Manual' }),
    );
    expect(shot.speak).toBeNull();
  });
});
