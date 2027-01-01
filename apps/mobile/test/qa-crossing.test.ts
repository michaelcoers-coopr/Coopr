import React, { createElement as h } from 'react';
import { act, create, type ReactTestRenderer, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { bagNumbers, buildProfiles, buildTalkContext, PRACTICE_POLICY, type DistanceProfile } from '@coopr/engine';
import { shotMap, type CourseKey } from '@coopr/course';
import { compareCarries } from '../src/hole/carry-options';
import { HoleShell } from '../src/hole/shell';
import { useHoleDecision } from '../src/caddie-decision-view';
import { useTalkCaddie, YardageLine } from '../src/talk-overlay';
import { requestTalk } from '../src/talk-client';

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
vi.mock('expo-router', () => ({ useFocusEffect: (fn: () => void) => React.useEffect(() => focused ? fn() : undefined, [fn, focused]) }));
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
const first = measured('Hybrid', 230, 5);
const leave = compareCarries({ candidateClubIds: ['Hybrid'], profiles: [first], policy: PRACTICE_POLICY },
  shotMap('auburn', 1, 'white')!)[0]!.leave;
const second = measured('Iron', leave - 3, 1);
const clubs = ['Driver', 'Hybrid', 'Iron'].map(id => ({ id, label: id, slot: 'in_play' }));
const store = { clubs, profiles: [] as DistanceProfile[], shots: [], wedges: {} };
const start = { courseId: 'auburn' as CourseKey, roundId: 'fiction', hole: 1, tee: 'white', cardYards: 390,
  policy: PRACTICE_POLICY, gps: null as { yards: number; time: number } | null };
let view: ReactTestRenderer, checked: ReturnType<typeof useHoleDecision>, talk: ReturnType<typeof useTalkCaddie>;
let focused = true, omit = false, wrongHole = false;
const noop = () => {};
function Screen(input: typeof start) {
  checked = useHoleDecision(input);
  const d = checked.decision;
  talk = useTalkCaddie({ decision: omit ? undefined : d, decisionKey: omit ? undefined : checked.key, hole: wrongHole ? 2 : input.hole, par: 4, gpsYards: null,
    onScore: noop, onPutts: noop, onSetClub: noop, onMiss: noop, onNext: noop });
  return h(React.Fragment, null, h(HoleShell, {
    background: null, plannerCourse: input.courseId, hole: input.hole, roundId: input.roundId, teeName: input.tee,
    courseName: input.courseId, par: 4, yardage: d.rawYards, yardageSource: checked.manual ? 'Manual' : checked.gps ? 'GPS' : 'Card',
    playsLike: d.adjustedYards, weatherLabel: '', strokes: null, onScore: noop, onNext: noop, onExit: noop, nextLabel: 'Next',
    onUseTeePlan: checked.onUseTeePlan, pick: d.pick, caddieLine: d.action, caddieReason: d.reason,
    strategy: checked.editor, onAsk: talk.open,
  }), talk.overlay);
}
function render(change: Partial<typeof start> = {}) {
  act(() => { view.update(h(Screen, { ...start, ...change })); });
}
function press(name: string) {
  const node = view.root.findAll((n: ReactTestInstance) => n.props.accessibilityLabel === name || n.props.title === name ||
    (n.type === 'Text' && n.children.join('') === name))[0]!;
  const button = node.props.onPress ? node : node.parent!;
  act(() => { button.props.onPress(); });
}
const choose = 'Use as estimated tee plan';
function menu() { press('More'); press('Plan shot'); press('My carries'); }
function select() { menu(); press(choose); expect(checked.decision.teePlan).toBeDefined(); }
beforeEach(() => {
  vi.stubGlobal('React', React);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn(() => { throw Error('offline'); }));
  store.clubs = clubs;
  store.profiles = [measured('Driver', 265, 5), first, second];
  act(() => { view = create(h(Screen, start)); });
});
afterEach(() => {
  act(() => view?.unmount());
  expect(fetch).not.toHaveBeenCalled();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  focused = true; omit = false; wrongHole = false;
});

const warn = "I can't confirm clearance.", pond = 'Can I clear the pond?', short = 'Would a 5-iron do it?';
const unsafe = /\b(?:yes|you can clear|you will clear|you'll clear|you can carry it|it will clear|safe to hit|you are safe|you.re safe|guaranteed|plenty of room|enough to clear)\b/i;
const input = () => view.root.findByProps({ accessibilityLabel: 'Typed ask' });
async function open(plan = true) {
  if (plan) select();
  press('More');
  await act(async () => { press('Ask COOPR'); });
  vi.useFakeTimers({ now: 1800000000000 });
}
async function turn(q: string, expectation: 'warn' | 'ordinary' | 'neutral' | 'missing', voice = false) {
  const n = sentences.mock.calls.length, at = Date.now();
  if (!voice) act(() => input().props.onChangeText(q));
  await act(async () => {
    if (voice) void talk.ask(q, 'voice');
    else input().props.onSubmitEditing();
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(sentences).toHaveBeenCalledTimes(n + 1);
  const firstLine = view.root.findByType(YardageLine).props.text;
  const speech = sentences.mock.calls[n]![1];
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  const final = view.root.findByType(YardageLine).props.text;
  expect(firstLine).toBe(speech[0]); expect(final).toBe(speech.join(' ')); expect(final).toBe(talk.reply);
  expect(final).not.toMatch(unsafe);
  if (expectation === 'warn') { expect.soft(firstLine, q).toBe(warn); if (firstLine === warn) expect(final).toMatch(/measure.*far edge/); }
  if (expectation === 'ordinary') expect.soft(firstLine, q).not.toBe(warn);
  if (expectation === 'missing') expect.soft(final, q).not.toMatch(/Tee plan|Hybrid|230|160|157|Driver|Iron|\d+ (?:yards|yd)/i);
  return at;
}
it.each([59999, 60000, 60001, 90000, -1])('boundary %i ms since acceptance', async ms => {
  await open(); const time = await turn(pond, 'warn');
  vi.setSystemTime(time + ms);
  await turn(short, ms >= 0 && ms < 60000 ? 'warn' : 'ordinary', true);
  await turn('What about driver?', ms >= 0 && ms < 60000 ? 'warn' : 'ordinary');
});
it('explicit new crossing after expiry then renewed twice', async () => {
  await open(); let t = await turn(pond, 'warn');
  vi.setSystemTime(t + 60001);
  t = await turn('Will this fly the creek?', 'warn', true);
  vi.setSystemTime(t + 59999);
  t = await turn(short, 'warn');
  vi.setSystemTime(t + 59999);
  await turn('How many yards do we need?', 'warn', true);
});
it.each(['My score', 'Wind check', 'What hole am I on?', 'How far do I carry my hybrid?',
  'How far to the green?', 'What was my average carry over the last five rounds?',
  'What was my average carry over the weekend?', 'What was my median carry over the season?',
  'What was my typical carry over the last ten shots?', 'Can we go over my carry numbers?',
  'Can I carry it more than 200 yards?', 'What was my average carry over the summer?',
  'How far do I carry it with my sand wedge?', 'How far did I carry it yesterday?',
])('topic %s', async q => {
  await open(); await turn(pond, 'warn', true); await turn(q, 'ordinary'); await turn(short, 'ordinary');
});
it.each([short, 'Would a five iron do it?', 'Would a 5 iron do it?', 'Would my 5-iron get me there?',
  'And a 5-iron?', 'Would a five-iron be enough?', 'What about my 3 wood?', 'Would a 3-wood do it?',
  'Would a wedge do it?', 'Would my hybrid do the trick?', 'Can I reach it?', 'Is 230 enough?',
  'Is 230 yards enough?', 'Is two hundred and thirty enough?', 'Can I make it?', 'And with a headwind?',
  'What about driver?', 'How much to carry?', 'Would that get us there?', 'Would a 5-iron do it from here?',
])('paired %s', async q => {
  await open(); await turn(q, 'ordinary'); await turn(pond, 'warn'); render(); await turn(q, 'warn', true); await turn('What about driver?', 'warn');
});
it.each(['Can I carry the marsh with a hybrid?', 'Can I fly the gully?', 'Can my hybrid carry the waste area?',
  'Will my hybrid make it across the arroyo?', 'Will 230 yards get me across safely?', 'Is the water in play?',
  'Will I clear the pond?', 'Would my 5-iron carry the canal?', 'Will my ball splash down in the pond?',
  'Can I fly the front lip?', 'Can my hybrid carry the gap?', 'Is the ditch reachable?',
  'Is the far bank within reach?', 'Can I get across the stream?', 'How much carry is needed to avoid a splash?',
  'Will I clear that by ten yards?', 'Is there enough carry to stay out of the drink?',
  'Will that take me over the water?', 'Is the pond in range from here?', 'Can I carry that creek from this lie?',
])('direct %s', async q => { await open(); await turn(q, 'warn', true); });
it.each(['Safe?', 'Enough?', 'Will that carry?', 'Is that enough?', 'Can I clear my plan?', 'Is that a safe shot?'])('ambiguous %s', async q => {
  await open(); await turn(q, 'neutral');
});
it.each(['close', 'system', 'blur', 'hole', 'round', 'course', 'tee', 'bag', 'manual', 'gps', 'unchanged'])('scope %s', async change => {
  await open(); await turn(pond, 'warn');
  const old = checked.key;
  if (['close', 'system', 'blur'].includes(change)) {
    if (change === 'close') press('Close caddie');
    if (change === 'system') act(() => view.root.findAll(n => String(n.type) === 'Modal' && n.props.transparent && n.props.onRequestClose && !('visible' in n.props)).at(-1)!.props.onRequestClose());
    if (change === 'blur') { focused = false; render(); focused = true; render(); }
    expect(talk.isOpen).toBe(false);
    await act(async () => { talk.open(); });
  } else if (change === 'unchanged') { render(); render(); expect(checked.key).toBe(old); }
  else {
    if (change === 'bag') { store.profiles = [measured('Driver', 251, 5), first, second]; render(); }
    else if (change === 'manual') {
      press('Why this club');
      act(() => view.root.findByProps({ accessibilityLabel: 'Current shot distance' }).props.onChangeText('121'));
    } else render(({ hole: { hole: 2 }, round: { roundId: 'two' }, course: { courseId: 'high-cedars' }, tee: { tee: 'blue' }, gps: { gps: { time: Date.now(), yards: 120 } } } as any)[change]);
    expect(checked.key).not.toBe(old);
    if (change === 'bag') store.profiles = [measured('Driver', 265, 5), first, second];
    if (change === 'manual') {
      render({ hole: 2 }); render(); expect(checked.decision.rawYards).toBe(121); expect(checked.decision.teePlan).toBeUndefined();
    }
    render();
  }
  await turn(short, change === 'unchanged' ? 'warn' : 'ordinary');
  await turn('Is that bunker in play?', 'warn', true);
});
it.each(['none', 'wrong hole', 'no plan', 'no profiles'])('context %s', async kind => {
  if (kind === 'none') omit = true;
  if (kind === 'wrong hole') wrongHole = true;
  if (kind === 'no profiles') store.profiles = [];
  render(); await open(kind === 'wrong hole');
  await turn(pond, kind === 'none' || kind === 'wrong hole' ? 'missing' : 'warn');
});
it.each(['closed', 'reopened', 'batched', 'blurred', 'new hole'])('retained typed submit %s', async mode => {
  await open();
  act(() => input().props.onChangeText(pond));
  const send = input().props.onSubmitEditing;
  if (mode === 'blurred') { focused = false; render(); }
  else if (mode === 'new hole') render({ hole: 2 });
  else if (mode !== 'batched') press('Close caddie');
  if (mode === 'reopened') await act(async () => { talk.open(); });
  await act(async () => {
    if (mode === 'batched') talk.close();
    send();
    await vi.advanceTimersByTimeAsync(1500);
  });
  expect.soft(sentences).not.toHaveBeenCalled();
  if (mode === 'blurred') { focused = true; render(); }
  if (!talk.isOpen) await act(async () => { talk.open(); });
  await turn(short, 'ordinary');
});
it.each(['close', 'blur', 'new hole', 'replacement'])('pending reply superseded by %s', async kind => {
  await open();
  act(() => {
    void talk.ask(pond);
    if (kind === 'close') talk.close();
    if (kind === 'blur') { focused = false; view.update(h(Screen, start)); }
    if (kind === 'new hole') view.update(h(Screen, { ...start, hole: 2 }));
    if (kind === 'replacement') void talk.ask('My score');
  });
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(sentences).toHaveBeenCalledTimes(kind === 'replacement' ? 1 : 0);
  if (kind === 'blur') { focused = true; render(); }
  if (!talk.isOpen) await act(async () => { talk.open(); });
  await turn(short, 'ordinary');
});
it.each(['Why', 'planner'])('retained panel callback %s', async panel => {
  if (panel === 'Why') { select(); press('Why this club'); } else menu();
  const find = (s: string) => view.root.findAll(n => n.props.accessibilityLabel === s || (n.type === 'Text' && n.children.join('') === s))[0]!;
  const node = find(panel === 'Why' ? 'Clear tee plan' : choose);
  const old = node.props.onPress ?? node.parent!.props.onPress;
  const close = view.root.findAll(n => String(n.type) === 'Modal' && n.props.visible && n.props.onRequestClose).at(-1)!.props.onRequestClose;
  const plan = checked.decision.teePlan;
  act(() => { close(); old(); });
  expect(checked.decision.teePlan).toBe(plan);
  if (panel === 'Why') press('Why this club'); else menu();
  act(() => old());
  expect(checked.decision.teePlan).toBe(plan);
  press(panel === 'Why' ? 'Clear tee plan' : choose);
  expect(Boolean(checked.decision.teePlan)).toBe(panel === 'planner');
});
it.each(['Can I carry the pond from the bunker?', 'Can I carry the water from a fairway bunker?',
  'Will I carry the water from the sand?', 'Can I carry the pond from here?', 'Will that get us over the lake?',
])('mixed lie %s', async q => {
  await open(); await turn(q, 'warn');
});
it.each([59999, 60000, 60001])('typed boundary %i', async age => {
  await open();
  const t = await turn(pond, 'warn', true);
  await act(async () => { await vi.advanceTimersByTimeAsync(age - (Date.now() - t)); });
  await turn(short, age < 60000 ? 'warn' : 'ordinary');
});
it('same typed phrase after 60 seconds then explicit new crossing', async () => {
  await open();
  const t = await turn(pond, 'warn');
  vi.setSystemTime(t + 60000);
  await turn(short, 'ordinary');
  await turn('Would a 5-iron clear the pond?', 'warn');
  await turn(short, 'warn');
});
it('unrelated historical carry without previous pond question', async () => {
  await open();
  await turn('What was my average carry over the weekend?', 'ordinary');
  await turn(short, 'ordinary', true);
});
it('ambiguous without a plan then crossing with a plan', async () => {
  await open(false); await turn(short, 'ordinary'); await turn(pond, 'warn');
  select(); await turn(short, 'ordinary');
});
it('same checked decision with different observation ID', async () => {
  await open(); await turn(pond, 'warn');
  const k = checked.key;
  store.profiles = [store.profiles[0]!, first, { ...second, measured: { ...second.measured!, observationIds: ['replacement'] } }];
  render(); expect(checked.key).not.toBe(k);
  await turn(short, 'ordinary');
});
it.each(['empty', 'bag only', 'bag with distance', 'unknown course', 'empty round'])('client %s', async kind => {
  select();
  const d = checked.decision;
  const base = { hole: 1, par: 4, gpsYards: null };
  const ctx = buildTalkContext(kind === 'empty' ? base : kind === 'unknown course' || kind === 'empty round' ?
    { ...base, decision: { ...d, scope: { ...d.scope, ...(kind === 'empty round' ? { roundId: '' } : { courseId: 'unknown' }) } } } :
    { ...base, profiles: [first], candidateClubIds: ['Hybrid'], selectedClubId: 'Hybrid', selectedClubLabel: 'Hybrid', gpsYards: kind === 'bag only' ? null : 210 });
  const r = await requestTalk(pond, ctx);
  expect(r.line).toBe(r.sentences.join(' '));
  expect(r.line).not.toMatch(unsafe);
  expect(r.line).not.toMatch(/Tee plan|Hybrid|230|160|157|Driver|Iron|\d+ (?:yards|yd)/i);
});
it.each(['from the bunker', 'from here'])('manual 121 crossing %s', async suffix => {
  await open();
  press('Why this club');
  act(() => view.root.findByProps({ accessibilityLabel: 'Current shot distance' }).props.onChangeText('121'));
  expect(checked.decision.rawYards).toBe(121);
  expect(checked.decision.teePlan).toBeUndefined();
  await turn('Can I carry the pond ' + suffix + '?', 'warn');
});
