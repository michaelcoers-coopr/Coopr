import React, { createElement as h } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { bagNumbers, buildProfiles, PRACTICE_POLICY, type DistanceProfile } from '@coopr/engine';
import { HoleShell } from '../src/hole/shell';
import { useHoleDecision } from '../src/caddie-decision-view';
import { useTalkCaddie } from '../src/talk-overlay';

vi.mock('../src/speech/tts', () => ({
  deviceSpeaker: () => ({ speak: vi.fn(), stop: vi.fn() }),
  caddieSpeaker: () => ({ speak: vi.fn(), stop: vi.fn() }),
  speakSentences: async () => {},
}));
vi.mock('../src/speech/voice-provider', () => ({
  caddieVoice: () => ({ kind: 'device', speak: vi.fn(), stop: vi.fn() }),
}));
vi.mock('../src/speech/recognize', () => ({ deviceSpeechAvailable: async () => false }));
vi.mock('../src/talk-prefs', () => ({ useTalkPrefs: () => ({ handsFree: false }) }));
vi.mock('../src/haptics', () => ({ tick: vi.fn() }));
vi.mock('../src/design/display-font', () => ({ useDisplayFace: () => 'system' }));
vi.mock('../src/web-storage', () => ({}));
vi.mock('../src/talk-preview', () => ({}));
vi.mock('expo-blur', () => ({ BlurView: 'Blur' }));
vi.mock('expo-router', () => ({ useFocusEffect: (fn: () => void) => React.useEffect(fn, [fn]) }));
vi.mock('expo-haptics', () => ({}));
vi.mock('expo-status-bar', () => ({ StatusBar: 'Status' }));
vi.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  StyleSheet: { create: (x: unknown) => x }, Platform: { OS: 'ios' },
  useWindowDimensions: () => ({ width: 320, height: 700, fontScale: 1 }),
  View: 'View', Text: 'Text', Pressable: 'Pressable', Modal: 'Modal', TextInput: 'Input',
  KeyboardAvoidingView: 'Keyboard', ScrollView: 'Scroll',
}));
vi.mock('react-native-svg', () => ({
  default: 'Svg', Circle: 'Circle', Line: 'Line', Polygon: 'Polygon', Polyline: 'Polyline', Path: 'Path', Text: 'Label',
}));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock('../src/clubhouse', () => ({ Action: 'Action', TonePicker: 'Tone', s: {}, navy: '', lime: '', paper: '' }));
vi.mock('../src/hole/note-editor', () => ({ NoteEditor: 'Note' }));
vi.mock('../src/speech/options', () => ({ VoiceOptions: 'Voice' }));
vi.mock('../src/hole/auto-next', () => ({ useAutoNext: () => null }));
vi.mock('../src/hole/green-slope', () => ({ GreenSlope: () => null }));
vi.mock('../src/hole/use-banter', () => ({ useBanter: () => ({ line: '' }) }));
vi.mock('../src/practice-carry', () => ({ PracticeCarry: () => null }));
vi.mock('../src/round-policy', () => ({ useActiveAdvicePolicy: () => PRACTICE_POLICY }));
vi.mock('../src/local-store', () => ({ useLocalStore: () => store }));
vi.mock('../src/golf', () => ({ useNumbers: () => ({ active: bagNumbers(store.clubs, store.profiles) }) }));

const clubs = ['Driver', 'Hybrid', 'Iron'].map(id => ({ id, label: id, slot: 'in_play' }));
const store = { clubs, profiles: [] as DistanceProfile[], shots: [], wedges: {} };
const noop = () => {};
let view: ReactTestRenderer;
let talk: ReturnType<typeof useTalkCaddie>;

function sky(observedAt: number, station = false) {
  return {
    available: true as const, observedAt, temperatureF: 70, windMph: 12, windFromDeg: 180,
    ...(station ? { reading: 'station' as const, station: 'KSEA' } : { reading: 'hosted' as const }),
  };
}

function Screen(input: { courseId: 'auburn' | 'high-cedars'; elevationFt: number | null; sky: ReturnType<typeof sky> | { available: false } }) {
  const checked = useHoleDecision({
    courseId: input.courseId, roundId: 'weather', hole: 1, tee: 'white', cardYards: 360, policy: PRACTICE_POLICY,
    cardConditions: { hole: 1, bearingDeg: 0, elevationFt: input.elevationFt, sky: input.sky },
  });
  talk = useTalkCaddie({
    decision: checked.decision, decisionKey: checked.key, hole: 1, par: 4, gpsYards: null,
    courseWeather: input.sky.available ? input.sky as never : undefined,
    onScore: noop, onPutts: noop, onSetClub: noop, onMiss: noop, onNext: noop,
  });
  return h(HoleShell, {
    background: null, plannerCourse: input.courseId, hole: 1, roundId: 'weather', teeName: 'white',
    courseName: input.courseId, par: 4, yardage: checked.decision.rawYards, yardageSource: 'Card',
    playsLike: checked.decision.adjustedYards, weatherLabel: '', strokes: null, onScore: noop, onNext: noop, onExit: noop, nextLabel: 'Next',
    pick: checked.decision.pick, caddieLine: checked.decision.action, caddieReason: checked.decision.reason,
    strategy: checked.editor, onAsk: talk.open,
  });
}

beforeEach(() => {
  vi.stubGlobal('React', React);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  vi.setSystemTime(1_800_000_000_000);
  store.profiles = [buildProfiles([{
    observationId: 'd1', clubId: 'Driver', clubLabel: 'Driver', environment: 'range', swingMode: 'stock',
    metric: 'carry', yards: 250, aggregation: 'shot', qualityLabel: 'unknown', lateralMiss: 'none',
  }])[0]!];
});
afterEach(() => {
  act(() => view?.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([
  ['auburn', 12],
  ['high-cedars', null],
] as const)('keeps the Ask answer when weather arrives or ages on %s', async (courseId, elevationFt) => {
  const start = { courseId, elevationFt, sky: { available: false as const } };
  act(() => { view = create(h(Screen, start)); });
  await act(async () => { talk.open(); });
  await act(async () => { void talk.ask('Why that club?', 'typed'); await vi.advanceTimersByTimeAsync(2000); });
  const before = talk.reply;
  expect(before.length).toBeGreaterThan(0);
  act(() => { talk.setDraft('still typing'); });

  act(() => { view.update(h(Screen, { ...start, sky: sky(Date.now() - 10 * 60_000, true) })); });
  expect(talk.reply.startsWith(before) || talk.reply.includes('before the weather update')).toBe(true);
  expect(talk.transcript).toBe('Why that club?');
  expect(talk.draft).toBe('still typing');

  const held = talk.reply;
  act(() => { view.update(h(Screen, { ...start, sky: { available: false } })); });
  expect(talk.reply.length).toBeGreaterThan(0);
  expect(talk.transcript).toBe('Why that club?');

  act(() => { view.update(h(Screen, { ...start, sky: sky(Date.now() - 10 * 60_000, true) })); });
  vi.setSystemTime(Date.now() + 61_000);
  act(() => { view.update(h(Screen, { ...start, sky: sky(Date.now() - 11 * 60_000, true) })); });
  expect(talk.reply.length).toBeGreaterThan(0);
  expect(talk.transcript).toBe('Why that club?');
  expect(held.length).toBeGreaterThan(0);
});
