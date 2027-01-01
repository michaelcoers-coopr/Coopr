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
const first = measured('Hybrid', 230, 5);
const leave = compareCarries({ candidateClubIds: ['Hybrid'], profiles: [first], policy: PRACTICE_POLICY },
  shotMap('auburn', 1, 'white')!)[0]!.leave;
const second = measured('Iron', leave - 3, 1);
const clubs = ['Driver', 'Hybrid', 'Iron'].map(id => ({ id, label: id, slot: 'in_play' }));
const store = { clubs, profiles: [] as DistanceProfile[], shots: [], wedges: {} };
const start = { courseId: 'auburn' as CourseKey, roundId: 'fiction', hole: 1, tee: 'white', cardYards: 390,
  policy: PRACTICE_POLICY, gps: null as { yards: number; time: number } | null };
let view: ReactTestRenderer, checked: ReturnType<typeof useHoleDecision>, talk: ReturnType<typeof useTalkCaddie>;
const noop = () => {};
function Screen(input: typeof start) {
  checked = useHoleDecision(input);
  const d = checked.decision;
  talk = useTalkCaddie({ decision: d, decisionKey: checked.key, hole: input.hole, par: 4, gpsYards: null,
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
async function hear() {
  press('Hear my club pick');
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}
function whySpeech() {
  return speak.mock.calls.filter((call) => !/^\d+ yards\./.test(String(call[0])));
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
});

it('applies only on explicit choice and uses one estimate on the card, Why, device speech and offline Ask', async () => {
  const original = checked.key;
  menu();
  expect(checked.decision.pick?.label).toBe('Driver');
  press(choose);
  const d = checked.decision;
  expect(checked.key).not.toBe(original);
  expect(d.teePlan).toMatchObject({ first: { clubId: 'Hybrid', count: 5 }, second: { clubId: 'Iron', count: 1 }, tentative: true, leave });
  expect(d.rawYards).toBe(390);
  expect(d.adjustedYards).toBeNull();
  expect(view.root.findByProps({ testID: 'club-call' }).children).toEqual(['Hybrid']);
  const card = JSON.stringify(view.toJSON());
  for (const text of ['Tentative lay-up estimate', '230 yd · measured carry (5 shots)', leave + ' yd left to center',
    'Iron carries ' + (leave - 3) + ' yd (1 shot)', 'Check hazards and the lie before each shot.']) expect(card).toContain(text);
  press('Why this club');
  expect(view.root.findByProps({ children: d.reason })).toBeTruthy();
  const line = d.action + '. ' + d.reason;
  await hear();
  expect(whySpeech().map((call) => call[0])).toContain(line);
  press('Done'); press('More');
  await act(async () => { press('Ask COOPR'); });
  vi.useFakeTimers();
  await act(async () => { press('Why that club?'); await vi.advanceTimersByTimeAsync(800); });
  const asked = line + " I haven't checked for water or bunkers.";
  expect(talk.reply).toBe(asked);
  expect(sentences.mock.calls[0]![1].join(' ')).toBe(asked);
  const ctx = buildTalkContext({ decision: d, hole: 1, par: 4, gpsYards: null });
  expect(ctx.gpsYards).toBeNull();
  expect((await requestTalk('What does this play like?', ctx)).line).toBe(asked);
  expect((await requestTalk('Club pick', ctx)).line).toBe(asked);
  expect((await requestTalk('Can I clear the water?', ctx)).line).toContain("can't confirm clearance");
});
it.each([{ hole: 2 }, { courseId: 'high-cedars' as const }, { tee: 'blue' }, { roundId: 'new' },
  { gps: { yards: 144, time: Date.now() } }])('does not resurrect after %j or a late callback', change => {
  select();
  const old = checked.onUseTeePlan!, plan = checked.decision.teePlan!;
  render(change);
  expect(checked.decision.teePlan).toBeUndefined();
  if ('gps' in change) expect(checked.decision.rawYards).toBe(144);
  render();
  act(() => old(plan));
  expect(checked.decision.teePlan).toBeUndefined();
});
it('clears on manual distance and does not return when the field is cleared', () => {
  select(); press('Why this club');
  const enter = (value: string) => act(() => view.root.findByProps({ accessibilityLabel: 'Current shot distance' }).props.onChangeText(value));
  enter('121');
  expect(checked.decision.rawYards).toBe(121);
  expect(checked.onUseTeePlan).toBeUndefined();
  enter('');
  expect(checked.decision.teePlan).toBeUndefined();
});
it('invalidates even when only observation identity changes, and on bag changes', () => {
  select();
  store.profiles = [store.profiles[0]!, first, { ...second, measured: { ...second.measured!, observationIds: ['replacement'] } }];
  render();
  expect(checked.decision.teePlan).toBeUndefined();
  select();
  store.clubs = clubs.slice(0, 2);
  render();
  expect(checked.decision.teePlan).toBeUndefined();
});
it.each(['total','noncomparable','mixed','missing','blended','reported'])('retains the ordinary card for %s evidence', mode => {
  const bad = { ...second };
  if (mode === 'total') bad.metric = 'total';
  if (mode === 'mixed') bad.environment = 'course';
  if (mode === 'noncomparable') bad.measured = { ...second.measured!, comparable: false };
  if (mode === 'blended') bad.blended = true;
  if (mode === 'reported') bad.reported = true;
  store.profiles = [store.profiles[0]!, first, ...(mode === 'missing' ? [] : [bad])];
  render(); menu();
  expect(JSON.stringify(view.toJSON())).not.toContain(choose);
  expect(checked.decision.pick?.label).toBe('Driver');
});
it('keeps the estimate with two five-shot bands and allows clearing', () => {
  store.profiles = [first, measured('Iron', leave, 5)];
  render(); select();
  expect(checked.decision.teePlan?.tentative).toBe(false);
  expect(checked.decision.action).toContain('Lay-up estimate');
  press('Why this club'); press('Clear tee plan');
  expect(checked.decision.teePlan).toBeUndefined();
});
it('ignores stale, future and out-of-range observations until a current fix supersedes the plan', () => {
  select();
  for (const gps of [{ yards: 90, time: Date.now() - 30000 }, { yards: 90, time: Date.now() + 5000 },
    { yards: 501, time: Date.now() }]) {
    render({ gps });
    expect(checked.gps).toBe(false);
    expect(checked.decision.teePlan).toBeDefined();
  }
  render({ gps: { yards: 90, time: Date.now() } });
  expect(checked.gps).toBe(true);
  expect(checked.decision.teePlan).toBeUndefined();
  render();
  expect(checked.decision.teePlan).toBeUndefined();
});
it('withdraws the choice while the menu is open if the second carry disappears', () => {
  menu();
  expect(JSON.stringify(view.toJSON())).toContain(choose);
  store.profiles = [first];
  render();
  expect(JSON.stringify(view.toJSON())).not.toContain(choose);
  expect(checked.decision.teePlan).toBeUndefined();
});

it('uses the High Cedars modeled leave and marks an unverified swing tentative even with five readings', () => {
  const courseId = 'high-cedars';
  const tee = shotMap(courseId, 1, 'white')!;
  const opening = { ...measured('Hybrid', 265, 5), swingMode: 'starter' };
  const option = compareCarries({ profiles: [opening], candidateClubIds: ['Hybrid'], policy: PRACTICE_POLICY }, tee)[0]!;
  store.profiles = [opening, measured('Iron', option.leave, 5)];
  render({ courseId });
  select();
  expect(checked.decision.teePlan).toMatchObject({
    leave: option.leave, tentative: true, first: { count: 5, band: null }, second: { count: 5 },
  });
  expect(checked.decision.reason).toContain('5 shots, swing type unverified');
  expect(checked.decision.reason).toContain('About ' + option.leave + ' yd left');
});

it('cancels an in-flight spoken explanation when the bag changes', async () => {
  select();
  vi.useFakeTimers();
  await act(async () => { void talk.ask('Why that club?', 'typed'); await vi.advanceTimersByTimeAsync(90); });
  expect(talk.reply).toContain('Hybrid');
  const gate = sentences.mock.calls[0]![2];
  expect(gate.stopped).toBe(false);
  store.clubs = clubs.slice(0, 1);
  render();
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  expect(gate.stopped).toBe(true);
  expect(talk.reply).toBe('');
  expect(checked.decision.teePlan).toBeUndefined();
});

// Renderer probes intentionally invoke handlers retained beyond their UI lifetime.
function retain(label: string) {
  const node = view.root.findAll(n => n.props.accessibilityLabel === label ||
    (n.type === 'Text' && n.children.join('') === label))[0]!;
  return node.props.onPress ?? node.parent!.props.onPress;
}

it('discards the menu on Map and ignores its selection even after reopening', () => {
  menu();
  const stale = retain(choose);
  press('Map');
  act(() => stale());
  expect(checked.decision.teePlan).toBeUndefined();
  act(() => retain('Done')());
  menu();
  act(() => stale());
  expect(checked.decision.teePlan).toBeUndefined();
  press(choose);
  expect(checked.decision.teePlan).toBeDefined();
});

it('does not restore a cleared choice or let obsolete Clear erase a replacement', () => {
  menu();
  const old = retain(choose);
  press(choose);
  press('Why this club');
  const clear = retain('Clear tee plan');
  press('Clear tee plan');
  act(() => old());
  expect(checked.decision.teePlan).toBeUndefined();
  press('Done');
  select();
  const replacement = checked.decision.teePlan;
  act(() => clear());
  expect(checked.decision.teePlan).toBe(replacement);
});

it('rejects old menu and decision callbacks across round changes', () => {
  menu();
  const old = retain(choose);
  const commit = checked.onUseTeePlan!;
  press(choose);
  const plan = checked.decision.teePlan!;
  render({ roundId: 'another' });
  select();
  const replacement = checked.decision.teePlan;
  act(() => { old(); commit(plan); });
  expect(checked.decision.teePlan).toBe(replacement);
});

it('keeps preview yardages inside the planner', () => {
  select();
  const key = checked.key;
  menu();
  press('Map');
  act(() => retain('Lay up')());
  act(() => retain('Done')());
  press('More');
  expect(checked.key).toBe(key);
  const labels = view.root.findAll(n => n.type === 'Text').map(n => n.children.join(''));
  expect(labels.some(label => /Tee plan.*~/.test(label))).toBe(false);
});

it.each(['manual', 'gps', 'clear'])('rejects retained Why speech after %s', async mode => {
  select();
  press('Why this club');
  const old = retain('Hear my club pick');
  if (mode === 'gps') render({ gps: { yards: 121, time: Date.now() } });
  else if (mode === 'clear') press('Clear tee plan');
  else act(() => view.root.findByProps({ accessibilityLabel: 'Current shot distance' }).props.onChangeText('121'));
  expect(checked.decision.teePlan).toBeUndefined();
  await act(async () => { await old(); await Promise.resolve(); await Promise.resolve(); });
  expect(whySpeech()).toHaveLength(0);
});

it('cancels an outstanding speaker import when Clear commits', async () => {
  select();
  press('Why this club');
  const hear = retain('Hear my club pick');
  let pending!: Promise<void>;
  act(() => { pending = hear(); });
  press('Clear tee plan');
  await act(async () => { await pending; await Promise.resolve(); await Promise.resolve(); });
  expect(stop).toHaveBeenCalled();
});

it('stops active Why playback when a current fix arrives', async () => {
  let finish!: () => void;
  speak.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  select();
  press('Why this club');
  press('Hear my club pick');
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(whySpeech()).toHaveLength(1);
  stop.mockClear();
  render({ gps: { yards: 121, time: Date.now() } });
  expect(stop).toHaveBeenCalled();
  await act(async () => { finish(); });
  expect(whySpeech()).toHaveLength(1);
});

it('allows a plan after GPS expiry and qualifies even one unverified swing', async () => {
  store.profiles = [first, { ...second, swingMode: 'starter' }];
  render({ gps: { yards: 100, time: Date.now() - 35000 } });
  expect(checked.gps).toBe(false);
  select();
  expect(checked.decision.reason).toContain('1 shot, swing type unverified');
  const ctx = buildTalkContext({ decision: checked.decision, hole: 1, par: 4, gpsYards: null });
  const reply = await requestTalk('Will I clear the lake?', ctx);
  expect(reply.line).toContain("can't confirm clearance");
  expect(reply.line).toContain(checked.decision.reason);
});

it('allows same-scope replacement and rejects a Clear retained from the first choice', () => {
  select();
  const previous = checked.decision.teePlan;
  press('Why this club');
  const oldClear = retain('Clear tee plan');
  press('Done');
  select();
  const replacement = checked.decision.teePlan;
  expect(replacement).not.toBe(previous);
  act(() => oldClear());
  expect(checked.decision.teePlan).toBe(replacement);
  press('Why this club');
  press('Clear tee plan');
  expect(checked.decision.teePlan).toBeUndefined();
});

function requestClose() {
  const modals = view.root.findAll(n => String(n.type) === 'Modal' && n.props.visible && n.props.onRequestClose);
  return modals[modals.length - 1]!.props.onRequestClose;
}

it.each(['Done', 'system'])('ends Why Clear immediately on %s and across reopening', (exit) => {
  select();
  const plan = checked.decision.teePlan;
  press('Why this club');
  const stale = retain('Clear tee plan');
  const close = exit === 'Done' ? view.root.findByProps({ title: 'Done' }).props.onPress : requestClose();
  act(() => { close(); stale(); });
  expect(checked.decision.teePlan).toBe(plan);
  press('Why this club');
  act(() => stale());
  expect(checked.decision.teePlan).toBe(plan);
  press('Clear tee plan');
  expect(checked.decision.teePlan).toBeUndefined();
});

it.each(['Map', 'system', 'preview'])('closes the carry menu before a batched replay via %s', (exit) => {
  menu();
  const stale = retain(choose);
  const close = exit === 'system' ? requestClose() : retain(exit === 'Map' ? 'Map' : 'Tentative lay-up estimate');
  act(() => { close(); stale(); });
  expect(checked.decision.teePlan).toBeUndefined();
  press('My carries');
  act(() => { close(); stale(); });
  expect(checked.decision.teePlan).toBeUndefined();
  press(choose);
  expect(checked.decision.teePlan).toBeDefined();
});

it.each([true, false])('accepts a valid menu selection across an unchanged render, retained=%s', (retained) => {
  menu();
  const old = retain(choose);
  render();
  act(() => { (retained ? old : retain(choose))(); });
  expect(checked.decision.teePlan).toBeDefined();
});

it.each(['Does that clear the bunker?', 'Will my hybrid clear the pond?', 'Is it safe?',
  'Can this carry the water?', 'Is that shot safe?', 'Will my 7-iron carry it?', 'Am I safe?',
  'Can we carry the lake?', 'Will I clear water?'])('explicitly declines clearance for %s', async (q) => {
  select();
  const ctx = buildTalkContext({ decision: checked.decision, hole: 1, par: 4, gpsYards: 110 });
  const reply = await requestTalk(q, ctx);
  expect(reply.line).toContain("can't confirm clearance");
  expect(reply.line).not.toMatch(/GPS|110 yards|you can clear|will clear|safe to/i);
});

it('keeps manual yardage on return without restoring the plan', () => {
  select();
  press('Why this club');
  act(() => view.root.findByProps({ accessibilityLabel: 'Current shot distance' }).props.onChangeText('121'));
  render({ hole: 2 });
  expect(checked.manual).toBe(false);
  render();
  expect(checked.manual).toBe(true);
  expect(checked.decision.rawYards).toBe(121);
  expect(checked.decision.teePlan).toBeUndefined();
});

it.each([
  'Can I get across the pond?', 'Is my landing area safe?', 'Will it make it over the lake?',
  'Is it safe to carry the bunker?', 'Is there enough carry to clear the water?', 'Is it safe?',
  'Can I safely cross the creek?', 'Do I have enough to get over the water?', 'Is the pond in play?',
  'Will that get me over the water?', 'Does it clear?', 'Is it safe over the water?',
  'Can I make it across the water?', 'Will I clear the pond?', 'Is it safe to hit over the lake?',
  // Additional spoken, elliptical and distance questions.
  'Could my 5-wood get us across?', 'Would that make it to the other side?',
  'Do you think I’ll fly the front bunker?', 'How much carry do I need to clear it?',
  'What club gets me over that creek?', 'How far is it to the far bank?',
  'Is 210 enough to make it over?', 'Can this get there without going in the water?',
  'Will my ball reach the sand trap?', 'Are those bunkers in play off the tee?',
  'Do I need to worry about water on the left?', 'Any hazards ahead?',
  'Where’s the creek?', 'Water in play?', 'How far to carry the ravine?',
  'Is that going to leave me short of the pond?', 'Am I going to clear those trees?',
  'Can we get it past the ditch?', 'Enough carry to cross?', 'Will that get me across it?',
  'Will this land safely beyond the penalty area?', 'Is there trouble in my landing zone?',
  'Is my hybrid long enough to get over it?', 'Do I have enough club to clear that?',
  '  COOPR,   can we safely make it across the stream?! ', 'Can I carry it?',
  'Will that put me in the bunker?', 'Will I be in the sand?', 'Water on the left?',
  'Hazards on this hole?', 'Over the water?', 'Do I have enough distance to clear it?',
])('declines an unverified crossing before any spoken or displayed estimate: %s', async (q) => {
  select();
  const ctx = buildTalkContext({ decision: checked.decision, hole: 1, par: 4, gpsYards: 110 });
  const reply = await requestTalk(q, ctx);
  expect(reply.line).toMatch(/^I can't confirm clearance\./);
  expect(reply.sentences[0]).toBe("I can't confirm clearance.");
  expect(reply.tools).toEqual([]);
  expect(reply.line).not.toMatch(/GPS|110 yards|you can clear|will clear|safe to|plenty of room/i);
  if (/\d/.test(reply.line)) expect(reply.line).toContain(checked.decision.reason);
});

it.each([
  'What club should I hit?', 'Why that club?', 'How far do I carry it?', 'How far can I carry my hybrid?',
  'Is my carry measured or estimated?', 'Does my carry include roll?', 'Will a headwind reduce my carry?',
  'Can I carry 200 yards?', 'Will my hybrid carry 210?', 'Is that enough club for the green?',
  'Can I clear my tee plan?', 'Is the sky clear?', 'Will the wind be across the fairway?',
  'Can we go over my numbers?', 'Can I hit it over 200 yards?', 'What is my average over five shots?',
  'What club should I use from the bunker?', 'How do I play out of the sand trap?',
  'What is a safe club off the tee?', 'Is my hybrid in play?', 'How far to the green?',
  'Will my sand wedge go over 100 yards?', 'How far can I carry it with my driver?',
  'What should I play in a greenside bunker?', 'Can we go over the evidence?',
])('preserves ordinary tee advice: %s', async (q) => {
  select();
  const d = checked.decision;
  const reply = await requestTalk(q, buildTalkContext({ decision: d, hole: 1, par: 4 }));
  expect(reply.line).toContain(d.action + '. ' + d.reason);
  expect(reply.tools).toEqual([]);
});

it('leaves score, weather, position and shot commands with their own handlers', async () => {
  select();
  const ctx = buildTalkContext({ decision: checked.decision, hole: 1, par: 4, scoreStrokes: 4 });
  expect((await requestTalk("What's my score?", ctx)).line).toContain('4 strokes');
  expect((await requestTalk('Wind check', ctx)).line).toContain('wind reading');
  expect((await requestTalk('What hole am I on?', ctx)).line).toContain('hole 1');
  expect((await requestTalk('Next hole', ctx)).tools[0]?.action?.tool).toBe('next_hole');
  expect((await requestTalk('I hit it in the hazard', ctx)).tools[0]?.action?.tool).toBe('mark_shot');
  expect((await requestTalk('I made four', ctx)).tools[0]?.action?.tool).toBe('log_score');
});

const warning = "I can't confirm clearance.";
async function openAsk() {
  select();
  press('More');
  await act(async () => { press('Ask COOPR'); });
  vi.useFakeTimers();
}

// Inspect the first rendered update as well as the first sentence handed to the speaker.
async function askTurn(text: string, crossing: boolean, kind: 'typed' | 'voice' = 'typed') {
  const count = sentences.mock.calls.length;
  await act(async () => {
    void talk.ask(text, kind);
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(sentences).toHaveBeenCalledTimes(count + 1);
  const spoken = sentences.mock.calls[count]![1][0];
  expect(view.root.findByType(YardageLine).props.text).toBe(spoken);
  if (crossing) expect(spoken).toBe(warning);
  else expect(spoken).not.toBe(warning);
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(talk.reply.startsWith(spoken)).toBe(true);
  expect(talk.reply).not.toMatch(/you can clear|you will clear|it's safe|safe to hit|guaranteed/i);
}

it.each([
  'What about driver?', 'Would a 5-iron do it?', 'Is 230 enough?', 'Can I reach it?',
  'How much to carry?', 'How many yards do I need?', 'Will that be enough?', 'What if I use my hybrid?',
])('requires the active crossing topic for %s', async question => {
  await openAsk();
  await askTurn(question, false);
  await askTurn('Think I can clear the pond?', true, 'voice');
  render();
  await askTurn(question, true);
  await askTurn('And into the wind?', true, 'voice');
});

it.each([
  'Wind check', 'My score', 'What hole am I on?', 'Can I clear my tee plan?',
  'Can we go over the last three rounds?', 'What is my median carry over the past week?',
  'Could you tell me how far I carry it with my driver?', 'How many yards do I carry it?',
  'Can I carry it 205 yards?', 'Do I usually carry it that far?', 'Can I carry it over 180?',
  'What is the distance to the green?', 'Is that enough club for the green?', 'What is my carry with a sand wedge?',
])('ends the crossing topic on %s', async other => {
  await openAsk();
  await askTurn('Can I clear it into the wind?', true);
  await askTurn(other, false);
  await askTurn('What about driver?', false);
});

it.each(['close', 'expiry', 'clock reversal', 'hole', 'round', 'tee', 'course', 'manual', 'GPS'])(
  'does not revive crossing context after %s', async change => {
    await openAsk();
    await askTurn('Is the creek in play?', true);
    if (change === 'close') {
      act(() => talk.close());
      await act(async () => { talk.open(); });
    } else if (change === 'expiry') {
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    } else if (change === 'clock reversal') {
      vi.setSystemTime(Date.now() - 10_000);
    } else if (change === 'manual') {
      press('Why this club');
      for (const value of ['121', '']) act(() => view.root.findByProps({ accessibilityLabel: 'Current shot distance' }).props.onChangeText(value));
    } else {
      render(change === 'hole' ? { hole: 2 } : change === 'round' ? { roundId: 'other' } :
        change === 'tee' ? { tee: 'blue' } : change === 'course' ? { courseId: 'high-cedars' } :
        { gps: { time: Date.now(), yards: 130 } });
      render();
    }
    await askTurn('Can I reach it?', false);
    await askTurn('Will I clear it if I hit driver?', true);
  },
);

it('does not let stale answers start a crossing topic', async () => {
  await openAsk();
  await act(async () => {
    void talk.ask('Can I clear the pond?');
    void talk.ask('My score');
    await vi.advanceTimersByTimeAsync(2000);
  });
  expect(sentences).toHaveBeenCalledTimes(1);
  await askTurn('What about driver?', false);
});

it.each([
  "I'm wondering if I can clear the water.", 'Think this clears the bunker?',
  'Will a 7 iron get me there without getting wet?', 'How far to clear the waste area?',
  'Will that clear it from the tee?', 'Can I clear that by five yards?', 'Do I clear it by ten yards?',
  'Will I carry it easily?', 'Is 230 enough to carry it?', 'How many yards do I need to carry it?',
])('puts uncertainty first without a prior crossing for %s', async q => {
  await openAsk();
  await askTurn(q, true, 'voice');
});
