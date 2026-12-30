(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { createElement, useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { PRACTICE_POLICY } from '@coopr/engine';

const engine = vi.hoisted(() => ({
  speaks: [] as string[],
  startMs: 0 as number | null,
  lineMs: 20,
  fail: null as null | 'before' | 'after',
  throwSpeak: false,
  pending: [] as Array<{ text: string; opts: { onStart?: () => void; onDone?: () => void; onError?: (error: Error) => void; onStopped?: () => void } }>,
}));

vi.mock('expo-speech', () => ({
  getAvailableVoicesAsync: async () => [],
  speak: (text: string, opts: { onStart?: () => void; onDone?: () => void; onError?: (error: Error) => void; onStopped?: () => void }) => {
    engine.speaks.push(text);
    engine.pending.push({ text, opts });
    if (engine.throwSpeak) throw new Error('engine');
    if (engine.fail === 'before') {
      queueMicrotask(() => opts.onError?.(new Error('engine')));
      return;
    }
    if (engine.startMs == null) return;
    setTimeout(() => {
      opts.onStart?.();
      if (engine.fail === 'after') opts.onError?.(new Error('engine'));
      else setTimeout(() => opts.onDone?.(), engine.lineMs);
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
import { playbackState, setCaddieMuted, speakCaddie, stopCaddieSpeech } from '../src/speech/playback';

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
  engine.lineMs = 20;
  engine.fail = null;
  engine.throwSpeak = false;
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

  it.each([0, 30, 400, 800, 1500, 5000])('speaks once when start arrives at %s ms', async (startMs) => {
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

  it.each([100, 400, 900, 1600])('does not replay a playing hole line when Ask opens at %s ms', async (openAt) => {
    engine.startMs = 0;
    engine.lineMs = 4000;
    await mount(hole(1, 368));
    await wait(openAt);
    await act(async () => {
      talkApi!.open();
    });
    await wait(2500);
    expect(engine.speaks.filter((line) => line.startsWith('368 yards.'))).toHaveLength(1);
  });

  it('does not repeat hole 2 after mute, reload, and unmute with an 800 ms start', async () => {
    const memory = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => {
        memory.set(key, value);
      },
    });
    engine.startMs = 800;
    engine.lineMs = 4000;
    await mount(hole(1, 368));
    await wait(200);
    await act(async () => setCaddieMuted(true));
    await wait(50);
    await act(async () => tree!.unmount());
    tree = null;
    await mount(hole(1, 368));
    await wait(50);
    await act(async () => setCaddieMuted(false));
    await wait(2000);
    await update(hole(2, 380));
    await wait(4000);
    expect(engine.speaks.filter((line) => line.startsWith('380 yards.')).length).toBe(1);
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

  const failures = [
    ['error before start', () => { engine.fail = 'before'; engine.startMs = 0; }],
    ['engine throw', () => { engine.throwSpeak = true; }],
    ['start never', () => { engine.startMs = null; }],
    ['error after start', () => { engine.fail = 'after'; engine.startMs = 0; }],
  ] as const;

  function healthy() {
    engine.fail = null;
    engine.throwSpeak = false;
    engine.startMs = 0;
  }

  it.each(failures)('lets later holes speak after %s on hole 1', async (_name, arm) => {
    arm();
    await mount(hole(1, 368));
    await wait(5000);
    const failedHole = engine.speaks.filter((line) => line.startsWith('368 yards.')).length;
    expect(failedHole).toBeGreaterThan(0);
    expect(failedHole).toBeLessThanOrEqual(2);
    healthy();
    await update(hole(2, 380));
    await wait(1200);
    expect(engine.speaks.filter((line) => line.startsWith('380 yards.'))).toHaveLength(1);
    expect(playbackState().error).toBeNull();
    await update(hole(3, 340));
    await wait(1200);
    expect(engine.speaks.filter((line) => line.startsWith('340 yards.'))).toHaveLength(1);
  });

  it.each(failures)('lets later holes speak after %s on hole 2', async (_name, arm) => {
    await mount(hole(1, 368));
    await wait(200);
    expect(engine.speaks.filter((line) => line.startsWith('368 yards.'))).toHaveLength(1);
    arm();
    await update(hole(2, 380));
    await wait(5000);
    const failedHole = engine.speaks.filter((line) => line.startsWith('380 yards.')).length;
    expect(failedHole).toBeGreaterThan(0);
    expect(failedHole).toBeLessThanOrEqual(2);
    healthy();
    await update(hole(3, 340));
    await wait(1200);
    expect(engine.speaks.filter((line) => line.startsWith('340 yards.'))).toHaveLength(1);
    expect(playbackState().error).toBeNull();
  });

  it('retries the failed line after tee change, manual entry, club change, unmute, and tap to listen', async () => {
    engine.fail = 'before';
    await mount(hole(1, 368));
    await wait(5000);
    expect(engine.speaks.filter((line) => line.startsWith('368 yards.')).length).toBeLessThanOrEqual(2);
    expect(playbackState().error).toBe('Caddie voice could not play.');

    healthy();
    await update({ ...hole(1, 365), tee: 'blue' });
    await wait(1200);
    expect(engine.speaks.filter((line) => line.startsWith('365 yards.'))).toHaveLength(1);
    expect(playbackState().error).toBeNull();

    engine.fail = 'before';
    await update({ ...hole(1, 150), tee: 'blue', source: 'Manual', club: '7 iron', clubYards: 148, aim: 'Green center' });
    await wait(5000);
    expect(playbackState().error).toBe('Caddie voice could not play.');
    healthy();
    await update({ ...hole(1, 142), tee: 'blue', source: 'Manual', club: '8 iron', clubYards: 140, aim: 'Green center' });
    await wait(1200);
    expect(engine.speaks.filter((line) => line.startsWith('142 yards.'))).toHaveLength(1);
    expect(playbackState().error).toBeNull();

    engine.fail = 'before';
    await update({ ...hole(1, 142), tee: 'blue', source: 'Manual', club: '7 iron', clubYards: 148, aim: 'Green center' });
    await wait(5000);
    expect(playbackState().error).toBe('Caddie voice could not play.');
    healthy();
    const beforeUnmute = engine.speaks.filter((line) => line.startsWith('142 yards.')).length;
    await act(async () => setCaddieMuted(true));
    await wait(500);
    await act(async () => setCaddieMuted(false));
    await wait(1200);
    expect(engine.speaks.filter((line) => line === '142 yards. 7 iron. Green center.')).toHaveLength(3);
    expect(playbackState().error).toBeNull();

    engine.fail = 'before';
    await update(hole(2, 380));
    await wait(5000);
    expect(playbackState().error).toBe('Caddie voice could not play.');
    healthy();
    let listening: Promise<boolean> | undefined;
    await act(async () => {
      listening = speakCaddie('Hear my club pick.', true);
    });
    await wait(100);
    await listening;
    await wait(1200);
    expect(engine.speaks.filter((line) => line === 'Hear my club pick.')).toHaveLength(1);
    expect(engine.speaks.filter((line) => line.startsWith('380 yards.'))).toHaveLength(2);
    expect(playbackState().error).toBeNull();
  });

  const actions = [
    'ask',
    'mute',
    'unmute',
    'next',
    'reload',
    'listen',
    'club',
    'tee',
    'manual',
    'leave',
    'background',
    'fail-before',
    'fail-throw',
    'fail-never',
    'fail-after',
  ] as const;

  it.each([0, 30, 800, 2000, 5000])('keeps each hole to its own line across action pairs at %s ms', async (startMs) => {
    engine.startMs = startMs;
    engine.lineMs = 4000;
    const pairs = actions.flatMap((first, index) => actions.slice(index + 1).map((second) => [first, second] as const));
    for (const [first, second] of pairs) {
      if (tree) await act(async () => tree!.unmount());
      tree = null;
      stopCaddieSpeech();
      setCaddieMuted(false);
      engine.speaks = [];
      engine.fail = null;
      engine.throwSpeak = false;
      engine.startMs = startMs;
      await mount(hole(1, 368));
      await wait(Math.min(startMs, 800) + 50);
      const apply = async (action: (typeof actions)[number]) => {
        if (!tree || !talkApi) await mount(hole(1, 368));
        if (action === 'ask') await act(async () => talkApi!.open());
        if (action === 'mute') await act(async () => setCaddieMuted(true));
        if (action === 'unmute') await act(async () => setCaddieMuted(false));
        if (action === 'next') await update(hole(2, 380));
        if (action === 'reload') {
          await act(async () => tree!.unmount());
          tree = null;
          engine.speaks = [];
          await mount(hole(1, 368));
        }
        if (action === 'listen') {
          let playing: Promise<boolean> | undefined;
          await act(async () => {
            playing = speakCaddie('Hear my club pick.', true);
          });
          await wait((engine.startMs ?? 0) + engine.lineMs + 100);
          if (engine.startMs == null) stopCaddieSpeech();
          await playing;
        }
        if (action === 'club') await update({ ...hole(1, 368), club: '3 wood', clubYards: 190 });
        if (action === 'tee') await update({ ...hole(1, 365), tee: 'blue' });
        if (action === 'manual') await update({ ...hole(1, 150), source: 'Manual', club: '7 iron', clubYards: 148, aim: 'Green center' });
        if (action === 'leave') {
          await act(async () => tree!.unmount());
          tree = null;
          engine.speaks = [];
          await mount(hole(1, 368));
        }
        if (action === 'background') {
          (AppState as { currentState: string }).currentState = 'background';
          await act(async () => {
            for (const listener of (AppState as { listeners: Set<(state: string) => void> }).listeners) listener('background');
          });
          (AppState as { currentState: string }).currentState = 'active';
          await act(async () => {
            for (const listener of (AppState as { listeners: Set<(state: string) => void> }).listeners) listener('active');
          });
        }
        if (action === 'fail-before') engine.fail = 'before';
        if (action === 'fail-throw') engine.throwSpeak = true;
        if (action === 'fail-never') engine.startMs = null;
        if (action === 'fail-after') engine.fail = 'after';
        await wait(action.startsWith('fail') ? 2200 : 450);
      };
      await apply(first);
      await apply(second);
      await wait(900);
      const counts = new Map<string, number>();
      for (const line of engine.speaks.filter((item) => item.includes(' yards.'))) {
        counts.set(line, (counts.get(line) ?? 0) + 1);
      }
      for (const [line, count] of counts) {
        expect(count, `${first} then ${second} at ${startMs}: ${engine.speaks.join(' | ')}`).toBeLessThanOrEqual(line.startsWith('380 yards.') ? 1 : 2);
      }
    }
  }, 60000);
});
