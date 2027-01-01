import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  advanceAutoCall,
  emptyAutoCall,
  SHOT_COOLDOWN_MS,
  SHOT_YARDS,
  type AutoCallInput,
  type ShotPick,
} from '../src/speech/auto-call';

const approach: ShotPick = { label: '7 iron', yards: 148, aim: 'Green center', fromTee: false };
const wedge: ShotPick = { label: 'PW', yards: 110, aim: 'Green center', fromTee: false };

function input(partial: Partial<AutoCallInput> & Pick<AutoCallInput, 'hole'>): AutoCallInput {
  return {
    pick: approach,
    source: 'GPS',
    gpsYards: 160,
    gpsAt: 20_000,
    screenYards: 160,
    tee: 'white',
    now: 20_000,
    muted: false,
    started: true,
    inFlight: false,
    failed: false,
    everyShot: true,
    ...partial,
  };
}

function openGpsCall() {
  const moving = advanceAutoCall(emptyAutoCall(), input({ hole: 4, gpsYards: 160, gpsAt: 20_000, screenYards: 160, now: 20_000 }));
  const settled = advanceAutoCall(
    moving.state,
    input({ hole: 4, gpsYards: 160, gpsAt: 22_600, screenYards: 160, now: 22_600 }),
  );
  expect(settled.speak).toMatch(/^160 yards\./);
  return settled.state;
}

describe('every-shot automatic calls', () => {
  it('speaks again after a settled GPS move past the shot threshold', () => {
    const state = openGpsCall();
    const walked = advanceAutoCall(
      state,
      input({ hole: 4, pick: wedge, gpsYards: 160 - SHOT_YARDS, gpsAt: 40_000, screenYards: 160 - SHOT_YARDS, now: 40_000 }),
    );
    expect(walked.speak).toBeNull();
    const settled = advanceAutoCall(
      walked.state,
      input({
        hole: 4,
        pick: wedge,
        gpsYards: 160 - SHOT_YARDS,
        gpsAt: 42_600,
        screenYards: 160 - SHOT_YARDS,
        now: 42_600,
      }),
    );
    expect(settled.speak).toMatch(new RegExp('^' + (160 - SHOT_YARDS) + ' yards\\.'));
  });

  it('stays quiet through GPS jitter and a short walk', () => {
    let state = openGpsCall();
    let now = 40_000;
    for (const yards of [158, 161, 157, 160, 152]) {
      now += 400;
      const tick = advanceAutoCall(
        state,
        input({ hole: 4, gpsYards: yards, gpsAt: now, screenYards: yards, now }),
      );
      expect(tick.speak).toBeNull();
      state = tick.state;
    }
    const settled = advanceAutoCall(
      state,
      input({ hole: 4, gpsYards: 152, gpsAt: now + 2_600, screenYards: 152, now: now + 2_600 }),
    );
    expect(settled.speak).toBeNull();
  });

  it('does not talk over itself before the cooldown ends', () => {
    const state = openGpsCall();
    const early = advanceAutoCall(
      state,
      input({
        hole: 4,
        pick: wedge,
        gpsYards: 120,
        gpsAt: 22_600 + SHOT_COOLDOWN_MS - 500,
        screenYards: 120,
        now: 22_600 + SHOT_COOLDOWN_MS - 500,
      }),
    );
    expect(early.speak).toBeNull();
    const laterMove = advanceAutoCall(
      early.state,
      input({
        hole: 4,
        pick: wedge,
        gpsYards: 120,
        gpsAt: 22_600 + SHOT_COOLDOWN_MS + 100,
        screenYards: 120,
        now: 22_600 + SHOT_COOLDOWN_MS + 100,
      }),
    );
    expect(laterMove.speak).toBeNull();
    const later = advanceAutoCall(
      laterMove.state,
      input({
        hole: 4,
        pick: wedge,
        gpsYards: 120,
        gpsAt: 22_600 + SHOT_COOLDOWN_MS + 2_700,
        screenYards: 120,
        now: 22_600 + SHOT_COOLDOWN_MS + 2_700,
      }),
    );
    expect(later.speak).toMatch(/^120 yards\./);
  });

  it('keeps one call per hole when every-shot talk is off', () => {
    const first = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 4, everyShot: false, gpsYards: 160, gpsAt: 20_000, screenYards: 160, now: 20_000 }),
    );
    const settled = advanceAutoCall(
      first.state,
      input({ hole: 4, everyShot: false, gpsYards: 160, gpsAt: 22_600, screenYards: 160, now: 22_600 }),
    );
    expect(settled.speak).toMatch(/^160 yards\./);
    const moved = advanceAutoCall(
      settled.state,
      input({ hole: 4, everyShot: false, pick: wedge, gpsYards: 120, gpsAt: 40_000, screenYards: 120, now: 40_000 }),
    );
    const again = advanceAutoCall(
      moved.state,
      input({ hole: 4, everyShot: false, pick: wedge, gpsYards: 120, gpsAt: 42_600, screenYards: 120, now: 42_600 }),
    );
    expect(again.speak).toBeNull();
  });

  it('holds a settled GPS call while the Score panel is open, then speaks it after close', () => {
    const state = openGpsCall();
    const walked = advanceAutoCall(
      state,
      input({
        hole: 4,
        pick: wedge,
        gpsYards: 160 - SHOT_YARDS,
        gpsAt: 40_000,
        screenYards: 160 - SHOT_YARDS,
        now: 40_000,
        scoreOpen: true,
      }),
    );
    const held = advanceAutoCall(
      walked.state,
      input({
        hole: 4,
        pick: wedge,
        gpsYards: 160 - SHOT_YARDS,
        gpsAt: 42_600,
        screenYards: 160 - SHOT_YARDS,
        now: 42_600,
        scoreOpen: true,
      }),
    );
    expect(held.speak).toBeNull();
    const released = advanceAutoCall(
      held.state,
      input({
        hole: 4,
        pick: wedge,
        gpsYards: 160 - SHOT_YARDS,
        gpsAt: 43_000,
        screenYards: 160 - SHOT_YARDS,
        now: 43_000,
        scoreOpen: false,
      }),
    );
    expect(released.speak).toMatch(new RegExp('^' + (160 - SHOT_YARDS) + ' yards\\.'));
    const shell = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/hole/shell.tsx'), 'utf8');
    expect(shell).toContain("scoreOpen: panel === 'score'");
  });

  it('speaks a later manual distance and ignores a card-only weather change', () => {
    const first = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 6, source: 'Manual', pick: approach, gpsYards: null, gpsAt: null, screenYards: 148, now: 10_000 }),
    );
    expect(first.speak).toMatch(/^148 yards\./);
    const manual = advanceAutoCall(
      first.state,
      input({
        hole: 6,
        source: 'Manual',
        pick: wedge,
        gpsYards: null,
        gpsAt: null,
        screenYards: 110,
        now: 10_000 + SHOT_COOLDOWN_MS + 100,
      }),
    );
    expect(manual.speak).toMatch(/^110 yards\./);

    const card = advanceAutoCall(
      emptyAutoCall(),
      input({ hole: 7, source: 'Card', pick: approach, gpsYards: null, gpsAt: null, screenYards: 148, now: 10_000 }),
    );
    const weather = advanceAutoCall(
      card.state,
      input({
        hole: 7,
        source: 'Card',
        pick: approach,
        gpsYards: null,
        gpsAt: null,
        screenYards: 160,
        now: 10_000 + SHOT_COOLDOWN_MS + 100,
      }),
    );
    expect(weather.speak).toBeNull();
  });
});
