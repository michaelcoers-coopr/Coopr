(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { createElement, useEffect, useState } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

const state = { settings: {} };
vi.mock('../src/use-play-location', () => ({ usePlayLocation: () => ({ player: null }) }));
vi.mock('../src/hole/course-drawing', () => ({ CourseDrawing: 'Drawing' }));
const blank = Array.from({ length: 18 }, () => null as number | null);

let cedarsOpen: {
  hole: number;
  tee: 'white' | 'blue' | 'gold' | 'red';
  strokes: Array<number | null>;
  id?: string;
} | null = null;
let auburnOpen: { hole: number; tee: 'white' | 'blue' | 'gold'; strokes: Array<number | null> } | null = null;
let courseOpen: { hole: number; strokes: Array<number | null> } | null = null;
let playHoles = blank.slice();
let playHole = 1;
let notifies = 0;
const listeners = new Set<() => void>();
let shellProps: {
  hole?: number;
  yardage?: number | null;
  notes?: unknown;
  strokes?: number | null;
  saveFailed?: boolean;
  onRetrySave?: () => void;
  onHome?: () => void;
  scorecard?: import('../src/hole/recap').Recap;
  onScore?: (score: number | null, target?: number) => void;
  onRevert?: () => void;
  onNext?: () => void;
} = {};
let writeFailure = false;
const navigations: string[] = [];
const finishedRounds: string[] = [];

vi.mock('../src/device-store', () => ({
  readDevice: () => state,
  subscribeDevice: () => () => {},
  writePlayerSettings: vi.fn(),
  deviceSaveFailed: () => writeFailure,
  retryDeviceSave: () => {
    writeFailure = false;
    return true;
  },
}));

// These tests exercise the existing round/score lifecycle. Policy persistence and
// checked decisions have separate real-provider tests; keep this fixture in practice.
vi.mock('../src/round-policy', () => ({
  useRoundPolicy: () => ({
    policy: { mode: 'practice', competitive: false, confirmed: true },
    mode: 'practice',
    dialog: null,
    open: () => undefined,
  }),
}));

vi.mock('../src/personal-round-save', () => ({
  useRoundSaveFailed: () => writeFailure,
  finishHighCedarsRound: async (
    _open: unknown,
    _round: unknown,
    complete: (commit: () => boolean) => Promise<boolean>,
  ) => {
    if (writeFailure) return false;
    return complete(() => {
      finishedRounds.push('high-cedars');
      cedarsOpen = null;
      return true;
    });
  },
  finishPersonalRound: (course: string) => {
    if (writeFailure) return false;
    finishedRounds.push(course);
    if (course === 'auburn') auburnOpen = null;
    else cedarsOpen = null;
    return true;
  },
}));

function notifyStore() {
  notifies += 1;
  if (notifies > 12) throw new Error('store update loop');
  for (const listener of listeners) listener();
}

vi.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  Modal: 'Modal',
  View: 'View',
  ScrollView: 'ScrollView',
  Text: 'Text',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Image: 'Image',
  StyleSheet: { create: (styles: unknown) => styles },
  Platform: { OS: 'web' },
  Linking: { openURL: () => Promise.resolve() },
}));

vi.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  useLocalSearchParams: () => ({ courseId: 'sample-links' }),
  Redirect: () => null,
  Stack: { Screen: () => null },
  router: { push: () => undefined, replace: (path: string) => navigations.push(path) },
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

vi.mock('../src/course-round', () => ({
  readCourseOpen: () => courseOpen,
  saveCourseOpen: (_id: string, round: typeof courseOpen) => {
    courseOpen = round;
  },
  clearCourseOpen: () => {
    courseOpen = null;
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
      profiles: [],
      clubs: [],
      wedges: {},
      adoptPersonalRound: (round: NonNullable<typeof cedarsOpen>) => {
        playHoles = [...round.strokes];
        playHole = round.hole;
        notifyStore();
      },
      completePersonalRound: async (commit: () => boolean) => {
        if (!commit()) return false;
        playHoles = blank.slice();
        playHole = 1;
        notifyStore();
        return true;
      },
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
  beforeAll(async () => {
    await import('../app/auburn/play');
    await import('../app/cedars/play');
  }, 30_000);
  beforeEach(() => {
    cedarsOpen = null;
    auburnOpen = null;
    courseOpen = null;
    playHoles = blank.slice();
    playHole = 1;
    notifies = 0;
    listeners.clear();
    shellProps = {};
    writeFailure = false;
    navigations.length = 0;
    finishedRounds.length = 0;
  });

  it.each(['auburn', 'high-cedars'])(
    'keeps %s on the round after failed Exit/Finish and finishes only once after recovery',
    async (course) => {
      const open = { hole: 18, tee: 'white' as const, strokes: blank.map((value, i) => (i === 17 ? 4 : value)) };
      if (course === 'auburn') auburnOpen = open;
      else cedarsOpen = { ...open, id: 'same-round' };
      const component =
        course === 'auburn'
          ? (await import('../app/auburn/play')).default
          : (await import('../app/cedars/play')).default;
      const renderer = await mount(component);
      writeFailure = true;
      await act(async () => shellProps.onScore!(5));
      expect(shellProps.saveFailed).toBe(true);
      await act(async () => shellProps.onHome!());
      expect(navigations).toEqual([]);
      await act(async () => shellProps.onNext!());
      expect(finishedRounds).toEqual([]);
      expect(course === 'auburn' ? auburnOpen : cedarsOpen).not.toBeNull();
      expect(shellProps.strokes).toBe(5);
      writeFailure = false; // Storage has recovered independently of the Retry button.
      await act(async () => shellProps.onRetrySave!());
      const finish = shellProps.onNext!;
      await act(async () => {
        finish();
        finish();
      });
      expect(finishedRounds).toEqual([course]);
      expect(course === 'auburn' ? auburnOpen : cedarsOpen).toBeNull();
      await act(async () => renderer.unmount());
    },
  );

  it.each(['auburn', 'high-cedars', 'sample-links'])(
    'corrects and clears an earlier %s score without moving the live hole',
    async (course) => {
      vi.stubEnv('EXPO_PUBLIC_FOUNDER_TOOLS', '1');
      try {
        const open = {
          hole: 7,
          tee: 'white' as const,
          strokes: blank.map((_, i) => (i === 0 ? 5 : i === 6 ? 3 : null)),
        };
        if (course === 'auburn') auburnOpen = open;
        else if (course === 'high-cedars') cedarsOpen = { ...open, id: 'correction' };
        else courseOpen = open;
        const screen =
          course === 'auburn'
            ? await import('../app/auburn/play')
            : course === 'high-cedars'
              ? await import('../app/cedars/play')
              : await import('../app/c/[courseId]/play');
        const renderer = await mount(screen.default);
        expect(shellProps.scorecard).toMatchObject({ gross: 8, scored: 2 });
        await act(async () => shellProps.onScore!(null, 1));
        expect(shellProps.scorecard).toMatchObject({ gross: 3, scored: 1 });
        await act(async () => shellProps.onRevert!());
        expect(shellProps.scorecard).toMatchObject({ gross: 8, scored: 2 });
        await act(async () => shellProps.onScore!(4, 1));
        expect(shellProps.scorecard).toMatchObject({ gross: 7, scored: 2 });
        expect(shellProps).toMatchObject({ hole: 7, strokes: 3 });
        await act(async () => renderer.unmount());
        const resumed = await mount(screen.default);
        expect(shellProps).toMatchObject({ hole: 7, strokes: 3, scorecard: { gross: 7, scored: 2 } });
        await act(async () => resumed.unmount());
      } finally {
        vi.unstubAllEnvs();
      }
    },
  );

  it('mounts a fresh High Cedars round on hole 1 without a store loop', async () => {
    const { default: CedarsPlay } = await import('../app/cedars/play');
    const renderer = await mount(CedarsPlay);
    expect(shellProps.hole).toBe(1);
    expect(shellProps.yardage).toBeTypeOf('number');
    expect(notifies).toBeLessThan(3);
    await act(async () => renderer.unmount());
  });

  it('mounts a resumed High Cedars round on the saved hole', async () => {
    cedarsOpen = {
      hole: 7,
      tee: 'blue',
      strokes: blank.map((value, index) => (index === 6 ? 5 : value)),
      id: 'round-a',
    };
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

  it('persists Undo across remount and clears generic Resume on Finish without Exit', async () => {
    // Exercise the generic route even in the production-flag test run.
    vi.stubEnv('EXPO_PUBLIC_FOUNDER_TOOLS', '1');
    try {
      courseOpen = { hole: 18, strokes: blank.map((value, index) => (index === 17 ? 4 : value)) };
      const { default: CoursePlay } = await import('../app/c/[courseId]/play');
      const first = await mount(CoursePlay);
      expect(shellProps.hole).toBe(18);
      await act(async () => shellProps.onScore!(7));
      expect(courseOpen?.strokes[17]).toBe(7);
      await act(async () => shellProps.onRevert!());
      expect(courseOpen?.strokes[17]).toBe(4);
      await act(async () => first.unmount());
      const resumed = await mount(CoursePlay);
      expect(shellProps.strokes).toBe(4);
      await act(async () => shellProps.onNext!());
      expect(courseOpen).toBeNull();
      await act(async () => resumed.unmount());
      const fresh = await mount(CoursePlay);
      expect(shellProps.hole).toBe(1);
      await act(async () => fresh.unmount());
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
