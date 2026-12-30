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

function Screen() {
  const checked = useHoleDecision({
    courseId: 'auburn', roundId: 'reopen', hole: 1, tee: 'white', cardYards: 150, policy: PRACTICE_POLICY,
    cardConditions: {
      hole: 1, bearingDeg: 0, elevationFt: 0,
      sky: { available: true, observedAt: Date.now(), temperatureF: 75, windMph: 10, windFromDeg: 0 },
    },
  });
  talk = useTalkCaddie({
    decision: checked.decision, decisionKey: checked.key, hole: 1, par: 4, gpsYards: null,
    onScore: noop, onPutts: noop, onSetClub: noop, onMiss: noop, onNext: noop,
    onUseYards: checked.onManual,
  });
  return h(React.Fragment, null, h(HoleShell, {
    background: null, plannerCourse: 'auburn', hole: 1, roundId: 'reopen', teeName: 'white',
    courseName: 'auburn', par: 4, yardage: checked.decision.rawYards, yardageSource: 'Card',
    playsLike: checked.decision.adjustedYards, weatherLabel: '', strokes: null, onScore: noop, onNext: noop, onExit: noop, nextLabel: 'Next',
    pick: checked.decision.pick, caddieLine: checked.decision.action, caddieReason: checked.decision.reason,
    strategy: checked.editor, onAsk: talk.open,
  }), talk.overlay);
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

it('clears the old question, answer and yardage offer when Ask is reopened', async () => {
  act(() => { view = create(h(Screen)); });
  await act(async () => { talk.open(); });
  await act(async () => { void talk.ask('90 yards to the pin, what club?', 'typed'); await vi.advanceTimersByTimeAsync(2000); });
  expect(talk.transcript).toBe('90 yards to the pin, what club?');
  expect(talk.reply.length).toBeGreaterThan(0);
  expect(view.root.findAllByProps({ accessibilityLabel: 'Use 90 yards' }).length).toBeGreaterThan(0);
  act(() => { talk.close(); });
  await act(async () => { talk.open(); });
  expect(talk.transcript).toBe('');
  expect(talk.reply).toBe('');
  expect(view.root.findAllByProps({ accessibilityLabel: 'Use 90 yards' })).toEqual([]);
});

it('shows the longer plan reply on a 320 point Ask sheet', async () => {
  act(() => { view = create(h(Screen)); });
  await act(async () => { talk.open(); });
  await act(async () => { void talk.ask('What club should I hit?', 'typed'); await vi.advanceTimersByTimeAsync(2000); });
  expect(talk.reply).toMatch(/I haven't checked for water or bunkers\.|Check hazards separately\./);
  expect(view.root.findByType('Scroll' as never)).toBeTruthy();
});

it('hides the more-below note once the answer is scrolled to the bottom', async () => {
  act(() => { view = create(h(Screen)); });
  await act(async () => { talk.open(); });
  await act(async () => { void talk.ask('Why that club?', 'typed'); await vi.advanceTimersByTimeAsync(2000); });
  const scroll = view.root.findByType('Scroll' as never);
  act(() => {
    scroll.props.onLayout({ nativeEvent: { layout: { height: 120 } } });
    scroll.props.onContentSizeChange(300, 400);
  });
  expect(view.root.findAll(node => node.type === 'Text' && node.children.join('') === 'More of the answer is below').length).toBe(1);
  act(() => {
    scroll.props.onScroll({ nativeEvent: { contentOffset: { y: 280 }, contentSize: { height: 400 }, layoutMeasurement: { height: 120 } } });
  });
  expect(view.root.findAll(node => node.type === 'Text' && node.children.join('') === 'More of the answer is below')).toEqual([]);
});
