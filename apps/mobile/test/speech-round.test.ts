(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { createElement, useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { PRACTICE_POLICY } from '@coopr/engine';

const engine = vi.hoisted(() => ({
  speaks: [] as string[],
  startMs: 0 as number | null,
  fail: null as null | 'before' | 'after',
  pending: [] as Array<{ text: string; opts: { onStart?: () => void; onDone?: () => void; onError?: (error: Error) => void; onStopped?: () => void } }>,
}));

vi.mock('expo-speech', () => ({
  getAvailableVoicesAsync: async () => [],
  speak: (text: string, opts: { onStart?: () => void; onDone?: () => void; onError?: (error: Error) => void; onStopped?: () => void }) => {
    engine.speaks.push(text);
    engine.pending.push({ text, opts });
    if (engine.fail === 'before') {
      queueMicrotask(() => opts.onError?.(new Error('engine')));
      return;
    }
    if (engine.startMs == null) return;
    setTimeout(() => {
      opts.onStart?.();
      if (engine.fail === 'after') opts.onError?.(new Error('engine'));
      else setTimeout(() => opts.onDone?.(), 20);
    }, engine.startMs);
  },
  stop: async () => {
    const current = engine.pending.pop();
    current?.opts.onStopped?.();
  },
}));

vi.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    listeners: new Set<(state: string) => void>(),
    addEventListener: (_: string, cb: (state: string) => void) => {
      (AppState as { listeners: Set<(state: string) => void> }).listeners.add(cb);
      return { remove: () => (AppState as { listeners: Set<(state: string) => void> }).listeners.delete(cb) };
    },
  },
  Modal: 'Modal',
  View: 'View',
  ScrollView: 'ScrollView',
  Text: 'Text',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  StyleSheet: { create: (styles: unknown) => styles },
  Platform: { OS: 'web' },
  KeyboardAvoidingView: 'KeyboardAvoidingView',
}));

vi.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('expo-blur', () => ({ BlurView: 'BlurView' }));
vi.mock('../src/haptics', () => ({ tick: async () => undefined }));
vi.mock('../src/design/display-font', () => ({ useDisplayFace: () => 'sans-serif' }));
vi.mock('../src/round-policy', () => ({
  useActiveAdvicePolicy: () => PRACTICE_POLICY,
}));
vi.mock('../src/device-store', () => ({
  readDevice: () => ({ settings: { handsFree: false, callouts: false } }),
  writePlayerSettings: vi.fn(),
}));
vi.mock('../src/speech/recognize', () => ({
  deviceSpeechAvailable: async () => false,
  listenForSpeech: async () => null,
}));
vi.mock('../src/talk-client', () => ({
  SAMPLE_ANSWER_LABEL: 'Sample',
  requestTalk: async () => ({ mode: 'sample', line: 'Hole 1.', sentences: ['Hole 1.'], tools: [] }),
}));

import { AppState } from 'react-native';
import { useAutoCaddieCall } from '../src/speech/use-auto-call';
import { useTalkCaddie } from '../src/talk-overlay';
import { setCaddieMuted, stopCaddieSpeech } from '../src/speech/playback';

type Shot = { hole: number; tee: string; yards: number; club: string; clubYards: number; aim: string; source?: 'Card' | 'GPS' | 'Manual' };

let talkApi: ReturnType<typeof useTalkCaddie> | null = null;

function Harness(shot: Shot) {
  useAutoCaddieCall({
    hole: shot.hole,
    pick: { label: shot.club, yards: shot.clubYards, aim: shot.aim, fromTee: shot.source !== 'Manual' },
    source: shot.source ?? 'Card',
    gpsYards: null,
    gpsAt: null,
    screenYards: shot.yards,
    tee: shot.tee,
    active: true,
  });
  const talk = useTalkCaddie({
    hole: shot.hole,
    par: 4,
    gpsYards: null,
    policy: PRACTICE_POLICY,
    onScore: () => undefined,
    onPutts: () => undefined,
    onSetClub: () => undefined,
    onMiss: () => undefined,
    onNext: () => undefined,
  });
  talkApi = talk;
  return talk.overlay;
}

let tree: ReactTestRenderer | null = null;

async function mount(shot: Shot) {
  await act(async () => {
    tree = create(createElement(Harness, shot));
  });
}

async function update(shot: Shot) {
  await act(async () => {
    tree!.update(createElement(Harness, shot));
  });
}

async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

const hole = (n: number, yards = 300 + n): Shot => ({
  hole: n,
  tee: 'white',
  yards,
  club: 'Driver',
  clubYards: 180,
  aim: 'Wide fairway',
});

beforeEach(() => {
  vi.useFakeTimers();
  engine.speaks = [];
  engine.pending = [];
  engine.startMs = 0;
  engine.fail = null;
  talkApi = null;
  setCaddieMuted(false);
  (AppState as { currentState: string }).currentState = 'active';
});

afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = null;
  stopCaddieSpeech();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('automatic speech with the talk overlay mounted', () => {
  it('speaks hole 1 once and each later hole once', async () => {
    await mount(hole(1, 368));
    await wait(50);
    expect(engine.speaks).toHaveLength(1);
    await update(hole(2, 380));
    await wait(900);
    expect(engine.speaks.filter((line) => line.startsWith('380 yards.'))).toHaveLength(1);
    await update(hole(3, 340));
    await wait(900);
    expect(engine.speaks.filter((line) => line.startsWith('340 yards.'))).toHaveLength(1);
  });

  it('speaks a tee change and a manual distance once', async () => {
    await mount(hole(2, 380));
    await wait(50);
    await update({ ...hole(2, 365), tee: 'blue' });
    await wait(900);
    expect(engine.speaks.filter((line) => line.startsWith('365 yards.'))).toHaveLength(1);
    await update({ ...hole(2, 150), source: 'Manual', club: '7 iron', clubYards: 148, aim: 'Green center' });
    await wait(900);
    expect(engine.speaks.filter((line) => line.startsWith('150 yards.'))).toHaveLength(1);
  });

  it.each([0, 30, 400, 800, 1500])('speaks once when start arrives at %s ms', async (startMs) => {
    engine.startMs = startMs;
    await mount(hole(1, 368));
    await wait(2200);
    expect(engine.speaks).toHaveLength(1);
  });

  it('does not retry forever when start never fires or the engine errors', async () => {
    engine.startMs = null;
    await mount(hole(1, 368));
    await wait(2000);
    expect(engine.speaks.length).toBeLessThanOrEqual(2);
    engine.speaks = [];
    engine.fail = 'before';
    await update(hole(2, 380));
    await wait(5000);
    expect(engine.speaks.length).toBeLessThanOrEqual(2);
    engine.speaks = [];
    engine.fail = 'after';
    engine.startMs = 0;
    await update(hole(3, 340));
    await wait(5000);
    expect(engine.speaks.length).toBeLessThanOrEqual(2);
  });

  it('lets Ask take over an automatic line and does not replay that line after', async () => {
    engine.startMs = 0;
    // Ask reply speech uses the same fake engine.
    await mount(hole(1, 368));
    await wait(100);
    expect(engine.speaks).toHaveLength(1);
    await act(async () => {
      talkApi!.open();
    });
    await wait(50);
    let asking: Promise<void> | undefined;
    await act(async () => {
      asking = talkApi!.ask('What hole am I on?', 'typed');
    });
    await wait(2000);
    await asking;
    const auto = engine.speaks.filter((line) => line.startsWith('368 yards.'));
    expect(auto).toHaveLength(1);
  });

  it('does not speak again after mute, unmute, background, or a fast next hole', async () => {
    await mount(hole(1, 368));
    await wait(50);
    await act(async () => setCaddieMuted(true));
    await wait(50);
    await update(hole(2, 380));
    await wait(50);
    await act(async () => setCaddieMuted(false));
    await wait(900);
    expect(engine.speaks, engine.speaks.join(' | ')).toEqual(expect.arrayContaining([expect.stringMatching(/^380 yards\./)]));
    expect(engine.speaks.filter((line) => line.startsWith('380 yards.'))).toHaveLength(1);
    (AppState as { currentState: string }).currentState = 'background';
    await act(async () => {
      for (const listener of (AppState as { listeners: Set<(state: string) => void> }).listeners) listener('background');
    });
    (AppState as { currentState: string }).currentState = 'active';
    await act(async () => {
      for (const listener of (AppState as { listeners: Set<(state: string) => void> }).listeners) listener('active');
    });
    await wait(900);
    expect(engine.speaks.filter((line) => line.startsWith('380 yards.'))).toHaveLength(1);
    await update(hole(3, 340));
    await update(hole(4, 193));
    await wait(900);
    expect(engine.speaks.filter((line) => line.startsWith('193 yards.'))).toHaveLength(1);
  });
});
