import React, { createElement as h } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  bagNumbers, buildCaddieDecision, buildProfiles, buildTalkContext, calculateDistance,
  PRACTICE_POLICY, type BagNumber, type DistanceInput, type DistanceProfile,
} from '@coopr/engine';
import { asksAboutClearance, checkedAnswer } from '../src/checked-answer';
import { requestTalk } from '../src/talk-client';
import { useHoleDecision } from '../src/caddie-decision-view';
import { useTalkCaddie } from '../src/talk-overlay';
import { HoleShell } from '../src/hole/shell';
import { cardConditions } from '../src/card-conditions';

const speak = vi.fn(), sentences = vi.fn(), stop = vi.fn();
vi.mock('../src/speech/tts', () => ({
  deviceSpeaker: () => ({ speak, stop }), caddieSpeaker: () => ({ speak, stop }), speakSentences: (...args: unknown[]) => sentences(...args),
}));
vi.mock('../src/speech/voice-provider', () => ({
  caddieVoice: () => ({ kind: 'device', speak, stop }),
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
  useWindowDimensions: () => ({ width: 390, height: 800, fontScale: 1 }),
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

function measured(id: string, yards: number, count: number) {
  return buildProfiles(Array.from({ length: count }, (_, i) => ({
    observationId: id + i, clubId: id, clubLabel: id, environment: 'range' as const, swingMode: 'stock',
    metric: 'carry' as const, yards, aggregation: 'shot' as const, qualityLabel: 'unknown' as const, lateralMiss: 'none' as const,
  })))[0]!;
}
const clubs = ['Driver', 'Hybrid', 'Iron'].map(id => ({ id, label: id, slot: 'in_play' }));
const store = { clubs, profiles: [] as DistanceProfile[], shots: [], wedges: {} };
const start = {
  courseId: 'auburn' as const, roundId: 'fiction', hole: 1, tee: 'white', cardYards: 150,
  policy: PRACTICE_POLICY, gps: null as { yards: number; time: number } | null,
  cardConditions: {
    hole: 1, bearingDeg: 0, elevationFt: 0,
    sky: { available: true as const, observedAt: 0, temperatureF: 75, windMph: 10, windFromDeg: 0 },
  },
};
let view: ReactTestRenderer, checked: ReturnType<typeof useHoleDecision>, talk: ReturnType<typeof useTalkCaddie>;
const noop = () => {};
function Screen(input: typeof start) {
  checked = useHoleDecision(input);
  const d = checked.decision;
  talk = useTalkCaddie({
    decision: d, decisionKey: checked.key, hole: input.hole, par: 4, gpsYards: null,
    onScore: noop, onPutts: noop, onSetClub: noop, onMiss: noop, onNext: noop,
  });
  return h(React.Fragment, null, h(HoleShell, {
    background: null, plannerCourse: input.courseId, hole: input.hole, roundId: input.roundId, teeName: input.tee,
    courseName: input.courseId, par: 4, yardage: d.rawYards, yardageSource: checked.manual ? 'Manual' : checked.gps ? 'GPS' : 'Card',
    playsLike: d.adjustedYards, weatherLabel: '', strokes: null, onScore: noop, onNext: noop, onExit: noop, nextLabel: 'Next',
    onUseTeePlan: checked.onUseTeePlan, pick: d.pick, caddieLine: d.action, caddieReason: d.reason,
    strategy: checked.editor, onAsk: talk.open,
  }), talk.overlay);
}

const now = 2_000_000;
const scope = { roundId: 'test', courseId: 'fiction', hole: 1, tee: 'A', targetId: '1:card', profileRevision: 'v1' };
const card: DistanceInput = {
  context: 'holeCard', target: { id: scope.targetId, kind: 'hole' }, rawYards: 150, now,
  headwindMph: 10, temperatureF: 75, elevationFeet: 0,
  evidence: {
    raw: { source: 'card' }, wind: { source: 'weather', observedAt: now, targetId: scope.targetId },
    temperature: { source: 'weather', observedAt: now },
    elevation: { source: 'terrain', targetId: scope.targetId },
  },
};
const bag: BagNumber[] = [140, 150, 165].map(yards => ({
  clubId: String(yards), label: 'Club ' + yards, yards,
  source: yards === 150 ? 'entered' : yards === 165 ? 'estimated' : 'measured',
  metric: yards === 165 ? 'total' : 'carry',
}));
function decide(change: Partial<DistanceInput> = {}) {
  const distance = calculateDistance({ ...card, ...change });
  if ('error' in distance) throw new Error(distance.error);
  return buildCaddieDecision({ scope, distance, metric: 'carry', profiles: [], numbers: bag });
}

beforeEach(() => {
  vi.stubGlobal('React', React);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn(() => { throw Error('offline'); }));
  store.clubs = clubs;
  store.profiles = [measured('Driver', 265, 5), measured('Hybrid', 230, 5), measured('Iron', 160, 5)];
});
afterEach(() => {
  act(() => view?.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it.each([
  'Can I carry the pond from the bunker?',
  'Can I fly the wash from this lie?',
  'Would a hybrid carry the swale?',
  'Is the canal in play from the sand?',
])('keeps a crossing ahead of a bunker lie: %s', async (q) => {
  const ctx = buildTalkContext({ decision: decide(), hole: 1, par: 3, gpsYards: null });
  const reply = await requestTalk(q, ctx);
  expect(reply.line).toMatch(/^I can't confirm clearance\./);
  expect(reply.line).not.toMatch(/Club 165|estimated total|Green center/i);
});

it.each([
  ['Would a five iron do it?', true],
  ['Would a seven wood get us there?', true],
  ['And a 4 iron from here?', true],
  ['What about driver?', true],
  ['Is two hundred and thirty enough?', true],
  ['And with a headwind?', true],
  ['Would a five iron do it?', false],
  ['What about driver?', false],
] as const)('treats equivalent short follow-ups only while a crossing is active: %s pending=%s', (q, pending) => {
  expect(asksAboutClearance(q, pending)).toBe(pending);
});

it.each([
  'What was my average carry over the weekend?',
  'What is my typical carry this spring?',
  'How far did I carry it on Tuesday?',
  'What was my median carry over the season?',
])('does not treat a historical carry window as a crossing: %s', async (q) => {
  expect(asksAboutClearance(q)).toBe(false);
  const ctx = buildTalkContext({ decision: decide(), hole: 1, par: 3, gpsYards: null });
  const reply = await requestTalk(q, ctx);
  expect(reply.line).not.toMatch(/can't confirm clearance/);
});

it.each([
  'How far do I carry it?',
  'Can I carry 200 yards?',
  'What club should I use from the bunker?',
  'Is the sky clear?',
])('keeps ordinary distance and lie questions ordinary: %s', (q) => {
  expect(asksAboutClearance(q)).toBe(false);
});

it('warns on a clearance question even when the checked context is missing or mismatched', async () => {
  const d = decide();
  for (const ctx of [
    buildTalkContext({ hole: 1, par: 3, gpsYards: 210 }),
    buildTalkContext({ decision: d, hole: 2, par: 3, gpsYards: null }),
    buildTalkContext({ decision: { ...d, scope: { ...d.scope, courseId: 'unknown' } }, hole: 1, par: 3, gpsYards: null }),
    buildTalkContext({ decision: { ...d, scope: { ...d.scope, roundId: '' } }, hole: 1, par: 3, gpsYards: null }),
  ]) {
    const reply = await requestTalk('Can I clear the pond?', ctx);
    expect(reply.line).toMatch(/can't confirm clearance/);
    expect(reply.line).not.toMatch(/Club 165|165 yd|Green center/i);
  }
  expect(checkedAnswer('Can I clear the pond?', buildTalkContext({ hole: 1, par: 3 }))).toMatch(/can't confirm clearance/);
});

it('does not reuse a checked club when the spoken target changed', async () => {
  const d = decide();
  const ctx = buildTalkContext({ decision: d, hole: 1, par: 3, gpsYards: null });
  for (const q of [
    'I have 90 yards to a different target. Which club?',
    'The pin is 90 yards. What club?',
    'I am 118 yards out. Which club should I hit?',
  ]) {
    const reply = await requestTalk(q, ctx);
    expect(reply.line).not.toContain(d.action);
    expect(reply.line).toMatch(/will not reuse the previous plan/i);
    expect(reply.offerYards).toBeGreaterThan(0);
  }
  expect((await requestTalk('What club should I hit?', ctx)).line).toContain(d.action);
  expect((await requestTalk('Can I carry 200 yards?', ctx)).line).not.toMatch(/enter that target distance/i);
  expect((await requestTalk('Will my hybrid carry 210?', ctx)).line).not.toMatch(/enter that target distance/i);
});

it('does not repeat a prior pick when the talk hole does not match the decision', async () => {
  const d = decide();
  const reply = await requestTalk('Club pick', buildTalkContext({ decision: d, hole: 2, par: 3, gpsYards: null }));
  expect(reply.line).not.toContain(d.action);
});

it('withholds card conditions while a manual yardage is unfinished', () => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  start.cardConditions.sky.observedAt = now;
  act(() => { view = create(h(Screen, start)); });
  expect(checked.decision.adjustedYards).toBe(165);
  act(() => view.root.findByProps({ accessibilityLabel: 'Why this club' }).props.onPress());
  act(() => view.root.findByProps({ accessibilityLabel: 'Current shot distance' }).props.onChangeText('160'));
  expect(checked.decision.rawYards).toBe(160);
  act(() => view.root.findByProps({ accessibilityLabel: 'Current shot distance' }).props.onChangeText('160.'));
  expect(checked.decision.adjustedYards).toBeNull();
  expect(checked.manual).toBe(false);
});

it('revalidates expired weather on a new spoken press without waiting for the next tick', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const input = {
    ...start,
    cardConditions: { ...start.cardConditions, sky: { ...start.cardConditions.sky, observedAt: now - 899_999 } },
  };
  act(() => { view = create(h(Screen, input)); });
  expect(checked.decision.adjustedYards).toBe(165);
  act(() => { view.root.findByProps({ accessibilityLabel: 'Why this club' }).props.onPress(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  const hearText = view.root.findAll(n => n.type === 'Text' && n.children.join('') === 'Hear my club pick')[0]!;
  const hear = hearText.props.onPress ? hearText : hearText.parent!;
  speak.mockClear();
  await act(async () => { await hear.props.onPress(); });
  expect(checked.decision.adjustedYards).toBeNull();
  expect(speak).toHaveBeenCalled();
  expect(String(speak.mock.calls[0]![0])).not.toMatch(/Estimated 165 yd/);
  expect(String(speak.mock.calls[0]![0])).toMatch(/stale|Unadjusted/i);
});

it('ignores a retained typed submit after close, reopen or a hole change', async () => {
  vi.useFakeTimers();
  act(() => { view = create(h(Screen, start)); });
  act(() => view.root.findByProps({ accessibilityLabel: 'More' }).props.onPress());
  await act(async () => { view.root.findByProps({ title: 'Ask COOPR' }).props.onPress(); });
  const input = view.root.findByProps({ accessibilityLabel: 'Typed ask' });
  act(() => input.props.onChangeText('Can I clear the pond?'));
  const send = input.props.onSubmitEditing;
  act(() => talk.close());
  await act(async () => { send(); await vi.advanceTimersByTimeAsync(1500); });
  expect(sentences).not.toHaveBeenCalled();
  await act(async () => { talk.open(); });
  await act(async () => { send(); await vi.advanceTimersByTimeAsync(1500); });
  expect(sentences).not.toHaveBeenCalled();
  act(() => { view.update(h(Screen, { ...start, hole: 2, cardConditions: { ...start.cardConditions, hole: 2 } })); });
  await act(async () => { talk.open(); });
  await act(async () => { send(); await vi.advanceTimersByTimeAsync(1500); });
  expect(sentences).not.toHaveBeenCalled();
});

it('does not invent card conditions when the sky object is missing', () => {
  expect(cardConditions({ hole: 1, bearingDeg: 0, elevationFt: 0 } as never, 1, '1:card')).toMatchObject({
    headwindMph: null, temperatureF: null,
  });
});
