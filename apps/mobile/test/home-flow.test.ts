import { createElement, useEffect } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { auburnCourse, highCedarsCourse } from '@coopr/course';
import { PRACTICE_POLICY, RESTRICTED_POLICY } from '@coopr/engine';
import HomeScreen from '../app/index';
import { updateDevice, resetDeviceForTests } from '../src/device-store';
import { readCourseWeather } from '../src/auburn-weather';
import { requestTalk } from '../src/talk-client';
import { homeRounds } from '../src/home/rounds';

const nav = vi.hoisted(() => ({ focused: true, onboarded: true, push: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  router: nav, Stack: { Screen: 'StackScreen' },
  useFocusEffect: (effect: () => void | (() => void)) => useEffect(() => nav.focused ? effect() : undefined, [effect, nav.focused]),
}));
vi.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View',
  StyleSheet: { create: (s: unknown) => s }, useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
}));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock('expo-status-bar', () => ({ StatusBar: 'StatusBar' }));
vi.mock('../src/design/display-font', () => ({ useDisplayFace: () => 'test' }));
vi.mock('../src/local-store', () => ({ useLocalStore: () => ({
  displayName: '', onboarded: nav.onboarded, clubs: [], profiles: [], wedges: {},
}) }));
vi.mock('../src/auburn-renders', () => ({ FittedCover: 'Cover', auburnRender: (hole: number) => hole }));
vi.mock('../src/auburn-weather', () => ({ readCourseWeather: vi.fn() }));
vi.mock('../src/talk-client', () => ({ requestTalk: vi.fn(), SAMPLE_ANSWER_LABEL: 'Sample answer' }));

let tree: ReactTestRenderer;
const button = (label: string) => tree.root.findByProps({ accessibilityLabel: label });
const content = () => JSON.stringify(tree.toJSON());
const auburn = { hole: 7, tee: 'gold' as const, strokes: Array(18).fill(null), advicePolicy: PRACTICE_POLICY };
const cedars = { hole: 1, tee: 'red' as const, strokes: [6, ...Array(17).fill(null)], advicePolicy: PRACTICE_POLICY };
const render = async () => { await act(async () => { tree = create(createElement(HomeScreen)); }); };
const ask = async () => {
  await act(async () => button('Ask the caddie').props.onPress());
  await act(async () => button('Ask').props.onChangeText('Which club?'));
  await act(async () => button('Send').props.onPress());
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v) });
  resetDeviceForTests();
  nav.focused = nav.onboarded = true;
  vi.mocked(readCourseWeather).mockResolvedValue({ available: false, reason: 'Offline' });
  vi.mocked(requestTalk).mockResolvedValue({ line: 'Sample reply', mode: 'sample', sentences: [], heard: true, tools: [] });
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  vi.resetAllMocks();
  resetDeviceForTests();
  vi.unstubAllGlobals();
});

it('defers weather during onboarding and binds the resumed course, score, tee and Ask to High Cedars', async () => {
  nav.onboarded = false;
  updateDevice(s => ({ ...s, highCedarsOpen: cedars }));
  await render();
  expect(nav.replace).toHaveBeenCalledWith('/onboard');
  expect(readCourseWeather).not.toHaveBeenCalled();
  nav.onboarded = true;
  await act(async () => tree.update(createElement(HomeScreen)));
  expect(readCourseWeather).toHaveBeenCalledWith(highCedarsCourse.latitude, highCedarsCourse.longitude, expect.any(Function), expect.any(AbortSignal));
  expect(tree.root.findAllByType('Cover' as never)).toHaveLength(0);
  button('Resume High Cedars, hole 1, red tees').props.onPress();
  expect(nav.push).toHaveBeenCalledWith('/cedars/play');
  await ask();
  expect(requestTalk).toHaveBeenCalledWith('Which club?', expect.objectContaining({
    hole: 1, par: highCedarsCourse.holes[0]!.par, scoreStrokes: 6,
    decision: expect.objectContaining({ scope: expect.objectContaining({ courseId: 'high-cedars', tee: 'red' }) }),
  }));
  expect(content()).toContain('Sample answer');
  await act(async () => updateDevice(s => ({ ...s, auburnOpen: auburn })));
  expect(content()).not.toContain('Sample answer');
  expect(readCourseWeather).toHaveBeenCalledTimes(1);
  await ask();
  expect(vi.mocked(requestTalk).mock.calls.at(-1)?.[1]).toMatchObject({ hole: 0, par: null, scoreStrokes: null });
  expect(button('Resume Auburn, hole 7, gold tees')).toBeTruthy();
  expect(button('Resume High Cedars, hole 1, red tees')).toBeTruthy();
});

it('drops old weather and replies on restriction, blur and return', async () => {
  const weather = Promise.withResolvers<Awaited<ReturnType<typeof readCourseWeather>>>();
  const talk = Promise.withResolvers<Awaited<ReturnType<typeof requestTalk>>>();
  vi.mocked(readCourseWeather).mockReturnValueOnce(weather.promise);
  vi.mocked(requestTalk).mockReturnValueOnce(talk.promise);
  updateDevice(s => ({ ...s, auburnOpen: auburn }));
  await render();
  expect(readCourseWeather).toHaveBeenCalledWith(auburnCourse.latitude, auburnCourse.longitude, expect.any(Function), expect.any(AbortSignal));
  expect(tree.root.findByType('Cover' as never).props.source).toBe(7);
  await ask();
  await act(async () => updateDevice(s => ({ ...s, auburnOpen: { ...auburn, advicePolicy: RESTRICTED_POLICY } })));
  expect(tree.root.findAllByType('Cover' as never)).toHaveLength(0);
  await act(async () => weather.resolve({ available: true, temperatureF: 99, windMph: 12, windFromDeg: 0,
    windGustMph: null, precipInPerHour: null, condition: null, attribution: { name: 'Apple Weather', legalUrl: 'https://weatherkit.apple.com/legal-attribution.html', logoDarkUrl: null, logoLightUrl: null } }));
  expect(content()).not.toContain('Apple Weather');
  nav.focused = false;
  await act(async () => tree.update(createElement(HomeScreen)));
  await act(async () => talk.resolve({ line: 'Old reply', mode: 'sample', sentences: [], heard: true, tools: [] }));
  nav.focused = true;
  await act(async () => tree.update(createElement(HomeScreen)));
  expect(content()).not.toContain('Old reply');
  expect(readCourseWeather).toHaveBeenCalledTimes(1);
});

it('keeps inactive courses out of Home and handles a generic preview save without an Auburn fallback', () => {
  const snapshot = { auburnOpen: null, highCedarsOpen: null, courseOpen: { missing: auburn, 'sample-links': auburn, auburn } };
  vi.stubEnv('EXPO_PUBLIC_FOUNDER_TOOLS', '0');
  try {
    expect(homeRounds(snapshot)).toEqual([]);
    vi.stubEnv('EXPO_PUBLIC_FOUNDER_TOOLS', '1');
    expect(homeRounds(snapshot)).toMatchObject([{ courseId: 'sample-links', route: '/c/sample-links/play', weather: null }]);
  } finally { vi.unstubAllEnvs(); }
});

it('shows the average only after three complete rounds with known par and leaves the fresh start neutral', async () => {
  const round = (id: string, par: number | null) => ({
    id, playedOn: '2026-12-01', courseName: 'Test',
    holes: Array.from({ length: 18 }, (_, i) => ({ number: i + 1, par, strokes: 4, putts: null, penalties: null, strokeIndex: null, yards: null })),
  });
  updateDevice(s => ({ ...s, rounds: [round('1', 4), round('2', 4), round('3', null)] }));
  await render();
  expect(content()).not.toContain('LAST 3 TO PAR');
  expect(readCourseWeather).not.toHaveBeenCalled();
  expect(button('Play').props.accessibilityState.selected).toBe(true);
  button('Rounds').props.onPress();
  expect(nav.replace).toHaveBeenCalledWith('/rounds');
  await act(async () => updateDevice(s => ({ ...s, rounds: [...s.rounds, round('4', 4)] })));
  expect(content()).toContain('avg E to par');
  expect(content()).toContain('Not an official handicap.');
});

it('opens Swing Lab and distance import directly and hides both shortcuts during restricted play', async () => {
  vi.stubEnv('EXPO_PUBLIC_FOUNDER_TOOLS', '1');
  await render();
  button('Swing Lab').props.onPress();
  expect(nav.push).toHaveBeenLastCalledWith('/swing');
  button('TrackMan & distances').props.onPress();
  expect(nav.push).toHaveBeenLastCalledWith('/bag/distances');
  await act(async () => updateDevice(s => ({ ...s, auburnOpen: { ...auburn, advicePolicy: RESTRICTED_POLICY } })));
  for (const accessibilityLabel of ['Swing Lab', 'TrackMan & distances']) {
    expect(tree.root.findAllByProps({ accessibilityLabel })).toHaveLength(0);
  }
  expect(button('Resume Auburn, hole 7, gold tees')).toBeTruthy();
});

it.each([undefined, '0'])('hides lab and import unless opted in (%s)', async flag => {
  vi.stubEnv('EXPO_PUBLIC_FOUNDER_TOOLS', flag);
  await render();
  for (const accessibilityLabel of ['Swing Lab', 'TrackMan & distances']) {
    expect(tree.root.findAllByProps({ accessibilityLabel })).toHaveLength(0);
  }
});
