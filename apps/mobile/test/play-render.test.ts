(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { createElement, useEffect, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

const blank = Array.from({ length: 18 }, () => null as number | null);

let cedarsOpen: { hole: number; tee: 'white' | 'blue' | 'gold' | 'red'; strokes: Array<number | null>; id?: string } | null = null;
let auburnOpen: { hole: number; tee: 'white' | 'blue' | 'gold'; strokes: Array<number | null> } | null = null;
let playHoles = blank.slice();
let playHole = 1;
let notifies = 0;
const listeners = new Set<() => void>();
let shellProps: { hole?: number; yardage?: number | null; notes?: unknown } = {};

function notifyStore() {
  notifies += 1;
  if (notifies > 12) throw new Error('store update loop');
  for (const listener of listeners) listener();
}

vi.mock('react-native', () => ({
  View: 'View',
  Text: 'Text',
  Pressable: 'Pressable',
  Image: 'Image',
  StyleSheet: { create: (styles: unknown) => styles },
  Platform: { OS: 'web' },
  Linking: { openURL: () => Promise.resolve() },
}));

vi.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  router: { push: () => undefined, replace: () => undefined },
}));

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

vi.mock('../src/hole/shell', () => ({
  HoleShell: (props: { hole?: number; yardage?: number | null; notes?: unknown }) => {
    shellProps = props;
    return null;
  },
}));

vi.mock('../src/hole/aerial', () => ({ HoleAerial: () => null }));
vi.mock('../src/courses/generated/images', () => ({ COURSE_IMAGES: {} }));
vi.mock('../src/auburn-renders', () => ({ FittedCover: () => null, auburnRender: () => 0 }));
vi.mock('../src/analysis/archive', () => ({ archiveRound: () => undefined }));
vi.mock('../src/auburn-weather', () => ({
  readCourseWeather: () => Promise.resolve({ available: false, reason: 'Weather is unavailable.' }),
  readAuburnWeather: () => Promise.resolve({ available: false, reason: 'Weather is unavailable.' }),
}));
vi.mock('../src/design/display-font', () => ({ useDisplayFace: () => 'sans-serif' }));
vi.mock('../src/talk-overlay', () => ({
  useTalkCaddie: () => ({ overlay: null, open: () => undefined }),
}));

vi.mock('../src/cedars-round', () => ({
  readHighCedarsOpen: () => cedarsOpen,
  saveHighCedarsOpen: (round: typeof cedarsOpen) => {
    cedarsOpen = round;
    notifyStore();
  },
  clearHighCedarsOpen: () => {
    cedarsOpen = null;
  },
}));

vi.mock('../src/auburn-round', () => ({
  readAuburnOpen: () => auburnOpen,
  saveAuburnOpen: (round: typeof auburnOpen) => {
    auburnOpen = round;
  },
  clearAuburnOpen: () => {
    auburnOpen = null;
  },
}));

vi.mock('../src/local-store', () => ({
  useLocalStore: () => {
    const [, setTick] = useState(0);
    useEffect(() => {
      const listener = () => setTick((value) => value + 1);
      listeners.add(listener);
      return () => listeners.delete(listener);
    }, []);
    return {
      holes: playHoles,
      currentHole: playHole,
      setStrokes: (hole: number, strokes: number | null) => {
        playHoles = playHoles.map((value, index) => (index === hole - 1 ? strokes : value));
        notifyStore();
      },
      setCurrentHole: (hole: number) => {
        playHole = hole;
        notifyStore();
      },
    };
  },
}));

async function mount(component: () => unknown): Promise<ReactTestRenderer> {
  let renderer: ReactTestRenderer | undefined;
  await act(async () => {
    renderer = create(createElement(component));
    await Promise.resolve();
  });
  return renderer!;
}

describe('hole screens render', () => {
  beforeEach(() => {
    cedarsOpen = null;
    auburnOpen = null;
    playHoles = blank.slice();
    playHole = 1;
    notifies = 0;
    listeners.clear();
    shellProps = {};
  });

  it('mounts a fresh High Cedars round on hole 1 without a store loop', async () => {
    const { default: CedarsPlay } = await import('../app/cedars/play');
    const renderer = await mount(CedarsPlay);
    expect(shellProps.hole).toBe(1);
    expect(shellProps.yardage).toBeTypeOf('number');
    expect(notifies).toBeLessThan(3);
    await act(async () => renderer.unmount());
  });

  it('mounts a resumed High Cedars round on the saved hole', async () => {
    cedarsOpen = { hole: 7, tee: 'blue', strokes: blank.map((value, index) => (index === 6 ? 5 : value)), id: 'round-a' };
    const { default: CedarsPlay } = await import('../app/cedars/play');
    const renderer = await mount(CedarsPlay);
    expect(shellProps.hole).toBe(7);
    expect(notifies).toBeLessThan(5);
    await act(async () => renderer.unmount());
  });

  it('mounts a fresh Auburn round and a resumed one', async () => {
    const { default: AuburnPlay } = await import('../app/auburn/play');
    const fresh = await mount(AuburnPlay);
    expect(shellProps.hole).toBe(1);
    expect(shellProps.yardage).toBeTypeOf('number');
    await act(async () => fresh.unmount());
    auburnOpen = { hole: 12, tee: 'white', strokes: blank.map((value, index) => (index === 11 ? 4 : value)) };
    const resumed = await mount(AuburnPlay);
    expect(shellProps.hole).toBe(12);
    await act(async () => resumed.unmount());
  });
});
