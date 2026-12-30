import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useFocusEffect } from 'expo-router';
import type { CourseWeather } from './auburn-weather';
import { ScrollView, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  adviceMode,
  buildTalkContext,
  buildCaddieDecision,
  stricterAdvicePolicy,
  createTalkMachine,
  talkTransition,
  type TalkAction,
  type TalkContextInput,
  type TalkMachine,
  type TalkTurn,
} from '@coopr/engine';
import { font, type } from '@coopr/tokens';
import { useDisplayFace } from './design/display-font';
import { BlurView } from 'expo-blur';
import { tick } from './haptics';
import { deviceSpeechAvailable, listenForSpeech, type HeardSpeech } from './speech/recognize';
import { caddieSpeaker, speakSentences } from './speech/tts';
import { playbackState, stopCaddieSpeech } from './speech/playback';
import { readTalkPreview } from './talk-preview';
import { requestTalk, SAMPLE_ANSWER_LABEL } from './talk-client';
import { webStore } from './web-storage';
import { useTalkPrefs } from './talk-prefs';
import { useActiveAdvicePolicy } from './round-policy';

const BARS = [0.35, 0.62, 0.9, 0.48, 1, 0.7, 0.4, 0.82, 0.55];

export interface TalkHandlers {
  supportsPutts?: boolean;
  supportsShotMarks?: boolean;
  onScore: (hole: number, strokes: number | null) => void;
  onPutts: (hole: number, count: number | null) => void;
  onSetClub: (clubId: string) => void;
  onMiss: (side: 'left' | 'right' | 'short' | 'fairway' | 'hazard', clubId: string | null, clubLabel: string) => void;
  onNext: () => void;
}

export function YardageLine({ text }: { text: string }) {
  const face = useDisplayFace();
  const parts = text.split(/(\d+(?:\.\d+)?)/);
  return (
    <Text style={styles.reply}>
      {parts.map((part, index) =>
        /^\d/.test(part) ? (
          <Text key={index} style={[styles.yards, { fontFamily: face }]}>
            {part}
          </Text>
        ) : (
          <Text key={index}>{part}</Text>
        ),
      )}
    </Text>
  );
}

export function Waveform({ live, compact = false }: { live: boolean; compact?: boolean }) {
  return (
    <View style={[styles.wave, compact && styles.waveCompact]} accessibilityLabel={live ? 'Live waveform' : 'Waveform'}>
      {BARS.map((height, index) => (
        <View key={index} style={[styles.bar, { height: (compact ? 6 : 16) + height * (compact ? 18 : 52), opacity: live ? 0.95 : 0.35 }]} />
      ))}
    </View>
  );
}

export function useTalkCaddie(input: TalkContextInput & TalkHandlers & {
  surface?: 'overlay' | 'sheet';
  courseWeather?: CourseWeather;
  cardSnapshot?: () => { line: string | null; clubId: string | null; clubLabel: string | null };
  onUseYards?: (yards: number) => void;
}): {
  overlay: ReactNode;
  isOpen: boolean;
  open: () => void;
  close: () => void;
  phase: TalkMachine['phase'];
  transcript: string;
  reply: string;
  sample: boolean;
  typed: boolean;
  draft: string;
  setDraft: (value: string) => void;
  askKind: 'typed' | 'voice' | null;
  voiceHint: string | null;
  askFocus: number;
  ask: (text: string, kind?: 'typed' | 'voice') => Promise<void>;
} {
  const activePolicy = useActiveAdvicePolicy();
  const policy = stricterAdvicePolicy(input.policy, activePolicy)!;
  // Surfaces without a checked card cannot fall back to the former one-shot club picker.
  const decision = input.decision ?? buildCaddieDecision({
    scope: { roundId: 'utility', courseId: 'unknown', hole: input.hole, tee: '', targetId: 'unknown', profileRevision: '' },
    policy, distance: null, metric: 'carry', profiles: [],
  });
  input = { ...input, policy, decision };
  const contextKey = JSON.stringify([input.decisionKey ?? input.decision, policy, input.hole,
    input.gpsYards, input.frontYards, input.backYards, input.headwindMph, input.elevationFeet,
    input.temperatureF, input.courseWeather, input.profiles, input.candidateClubIds, input.selectedClubId, input.selectedClubLabel]);
  const resetKey = JSON.stringify([
    policy, input.hole, input.decision?.scope.roundId, input.decision?.scope.courseId, input.decision?.scope.tee,
    input.decision?.scope.targetId, input.decision?.rawYards, input.decision?.scope.profileRevision,
    input.decision?.sampleCount, input.decision?.teePlan ?? null,
    input.gpsYards, input.profiles, input.candidateClubIds, input.selectedClubId,
  ]);
  const answerMark = useRef({ club: input.decision?.clubId ?? null, yards: input.decision?.adjustedYards ?? input.decision?.rawYards ?? null });
  const seenReset = useRef(resetKey);
  const currentKey = useRef(contextKey);
  currentKey.current = contextKey;
  const latest = useRef(input);
  latest.current = input;
  const prefs = useTalkPrefs();
  const machine = useRef(createTalkMachine(false));
  const gate = useRef({ stopped: false });
  const ear = useRef<HeardSpeech | null>(null);
  const earSession = useRef(0);
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<TalkMachine['phase']>('idle');
  const [transcript, setTranscript] = useState('');
  const [reply, setReply] = useState('');
  const [sample, setSample] = useState(false);
  const [typed, setTyped] = useState(true);
  const [draft, setDraft] = useState('');
  const [askKind, setAskKind] = useState<'typed' | 'voice' | null>(null);
  const [voiceHint, setVoiceHint] = useState<string | null>(null);
  const [askFocus, setAskFocus] = useState(0);
  const [offerYards, setOfferYards] = useState<number | null>(null);
  const [moreBelow, setMoreBelow] = useState(false);
  const answerBox = useRef({ view: 0, content: 0, y: 0 });
  const syncMoreBelow = () => {
    const box = answerBox.current;
    setMoreBelow(box.content > box.view + 8 && box.y + box.view < box.content - 8);
  };
  const [pendingScore, setPendingScore] = useState<{ key: string; hole: number; actions: TalkAction[] } | null>(null);
  const TYPE_INSTEAD = 'Voice needs the TestFlight build. Type it instead';
  // Only the previous accepted topic, scoped to this Ask session and checked decision.
  const crossing = useRef<{ key: string; at: number } | null>(null);
  const overlayOpen = useRef(false);
  const askSession = useRef(0);
  const endAskSession = () => {
    askSession.current += 1;
    crossing.current = null;
  };
  const turns = useRef<TalkTurn[]>([]);
  const appliedYards = useRef<number | null>(null);
  const preview = useRef(false);
  const speaker = useRef(caddieSpeaker('device'));

  const apply = (actions: TalkAction[]) => {
    const ctx = latest.current;
    for (const action of actions) {
      if (action.tool === 'log_score') {
        if (action.strokes != null) ctx.onScore(ctx.hole, action.strokes);
        if (action.putts != null) ctx.onPutts(ctx.hole, action.putts);
      } else if (action.tool === 'set_club' && action.clubId) {
        ctx.onSetClub(action.clubId);
      } else if (action.tool === 'mark_shot' && action.miss) {
        ctx.onMiss(action.miss, ctx.selectedClubId ?? null, ctx.selectedClubLabel ?? 'Shot');
      } else if (action.tool === 'next_hole') {
        ctx.onNext();
      }
    }
  };

  const stopEar = () => {
    earSession.current++;
    ear.current?.stop();
    ear.current = null;
  };

  const move = (event: 'listen' | 'think' | 'speak' | 'finish' | 'barge' | 'close') => {
    machine.current = { ...machine.current, handsFree: prefs.handsFree };
    const next = talkTransition(machine.current, event);
    machine.current = next;
    setPhase(next.phase);
    if (next.stopSpeech) {
      gate.current.stopped = true;
      speaker.current.stop();
      stopCaddieSpeech();
    }
    return next;
  };

  const ask = async (text: string, kind: 'typed' | 'voice' = 'voice') => {
    const spoken = text.trim();
    if (!spoken) return;
    setAskKind(kind);
    setPendingScore(null);
    stopEar();
    gate.current.stopped = true;
    speaker.current.stop();
    stopCaddieSpeech();
    const requestGate = { stopped: false };
    gate.current = requestGate;
    const requestKey = currentKey.current;
    const current = () => !requestGate.stopped && gate.current === requestGate && currentKey.current === requestKey;
    machine.current = { ...machine.current, phase: 'listening' };
    move('think');
    setTranscript(spoken);
    setReply('');
    setOfferYards(null);
    const snap = latest.current.cardSnapshot?.() ?? null;
    const context = buildTalkContext({
      ...latest.current,
      turns: turns.current,
      selectedClubId: snap?.clubId ?? latest.current.selectedClubId,
      selectedClubLabel: snap?.clubLabel ?? latest.current.selectedClubLabel,
      cardLine: snap?.line ?? null,
    });
    const prior = crossing.current;
    crossing.current = null;
    const age = prior ? Date.now() - prior.at : -1;
    const pending = prior?.key === requestKey && age >= 0 && age < 60_000;
    const result = await requestTalk(spoken, context, latest.current.courseWeather, pending);
    if (!current()) return;
    if (result.crossing) crossing.current = { key: requestKey, at: Date.now() };
    setSample(result.mode === 'sample');
    setOfferYards(result.offerYards ?? null);
    const nextTurns: TalkTurn[] = [...turns.current, { role: 'player', text: spoken }, { role: 'caddie', text: result.line }];
    turns.current = nextTurns.slice(-6);
    const requestedActions = result.tools.flatMap((tool) => tool.action ? [tool.action] : []);
    const unsupported = requestedActions.some(action => action.tool === 'log_score' && action.putts != null && !latest.current.supportsPutts)
      ? 'Putts cannot be saved from this screen.'
      : requestedActions.some(action => action.tool === 'mark_shot' && !latest.current.supportsShotMarks) ? 'Shot marks cannot be saved from this screen.' : null;
    const actions = unsupported ? [] : requestedActions;
    const scores = actions.filter(action => action.tool === 'log_score');
    if (scores.length) setPendingScore({ key: requestKey, hole: context.hole, actions: scores });
    apply(actions.filter(action => action.tool !== 'log_score'));
    const sentences = unsupported ? [unsupported] : scores.length ? [`Confirm the score for hole ${context.hole} before it is saved.`] : result.sentences;
    move('speak');
    const saying = playbackState().muted
      ? Promise.resolve()
      : speakSentences(speaker.current, sentences, requestGate);
    let shown = '';
    for (const sentence of sentences) {
      if (!current()) break;
      shown = shown ? `${shown} ${sentence}` : sentence;
      setReply(shown);
      void tick();
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    await saying;
    if (!current()) return;
    const done = move('finish');
    if (done.phase === 'listening') void startEar();
  };

  const typeInstead = () => {
    stopEar();
    setTyped(true);
    setVoiceHint(TYPE_INSTEAD);
    setAskKind('typed');
    setAskFocus((value) => value + 1);
    machine.current = { ...machine.current, phase: 'idle' };
    setPhase('idle');
  };

  const startEar = async () => {
    stopEar();
    gate.current.stopped = true;
    speaker.current.stop();
    stopCaddieSpeech();
    const listeningGate = { stopped: false };
    gate.current = listeningGate;
    const session = earSession.current;
    const listeningKey = currentKey.current;
    const current = () => earSession.current === session && !listeningGate.stopped && gate.current === listeningGate && currentKey.current === listeningKey;
    // Web and Expo Go have no on-device recognizer. The TestFlight build does.
    if (Platform.OS === 'web') {
      typeInstead();
      return;
    }
    let heardText = false;
    const heard = await listenForSpeech((text, final) => {
      if (!current()) return;
      if (text) {
        heardText = true;
        setTranscript(text);
        if (final) void ask(text, 'voice');
        return;
      }
      // The recognizer ended without a word. Leave the typed line focused.
      if (final && !heardText) typeInstead();
    });
    if (!current()) { heard?.stop(); return; }
    ear.current = heard;
    if (heard == null) {
      typeInstead();
      return;
    }
    setTyped(false);
    setVoiceHint(null);
  };

  const closeTalk = () => {
    overlayOpen.current = false;
    endAskSession();
    move('close');
    gate.current.stopped = true;
    speaker.current.stop();
    stopCaddieSpeech();
    stopEar();
    setOpen(false);
    setPendingScore(null);
  };

  const openTalk = () => {
    stopCaddieSpeech();
    gate.current.stopped = true;
    const openingGate = { stopped: false };
    gate.current = openingGate;
    const openingKey = currentKey.current;
    overlayOpen.current = true;
    setOpen(true);
    setReply('');
    setTranscript('');
    setDraft('');
    setOfferYards(null);
    setVoiceHint(null);
    void tick();
    void deviceSpeechAvailable().then((ready) => {
      if (openingGate.stopped || gate.current !== openingGate || currentKey.current !== openingKey) return;
      if (!ready || Platform.OS === 'web') {
        typeInstead();
        return;
      }
      const next = move(machine.current.phase === 'speaking' ? 'barge' : 'listen');
      if (next.stopSpeech) gate.current.stopped = true;
      if (next.phase === 'listening') void startEar();
    });
  };

  useEffect(() => {
    if (preview.current || input.hole < 1) return;
    if (input.gpsYards == null || input.gpsYards <= 0) return;
    const sim = readTalkPreview(webStore());
    if (!sim) return;
    preview.current = true;
    overlayOpen.current = true;
    setOpen(true);
    setTranscript(sim);
    setTyped(true);
    move('listen');
    void ask(sim, 'typed');
    // The preview sentence is a desk check. It runs once a real distance is on screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input.hole, input.gpsYards]);

  useEffect(() => {
    const yards = appliedYards.current;
    const decision = latest.current.decision;
    if (yards != null) {
      if (decision?.rawYards != null && Math.round(decision.rawYards) === yards) {
        appliedYards.current = null;
        setReply(`${decision.action}. ${decision.reason} Your number, ${yards} yards.`);
      }
      return;
    }
    gate.current.stopped = true;
    speaker.current.stop();
    stopEar();
    endAskSession();
    turns.current = [];
    setPendingScore(null);
    setReply(''); setTranscript(''); setDraft('');
    setOfferYards(null);
    machine.current = { ...machine.current, phase: 'idle' };
    setPhase('idle');
    return () => { gate.current.stopped = true; speaker.current.stop(); stopEar(); };
  }, [resetKey]);
  useEffect(() => {
    if (seenReset.current !== resetKey) {
      seenReset.current = resetKey;
      answerMark.current = { club: latest.current.decision?.clubId ?? null, yards: latest.current.decision?.adjustedYards ?? latest.current.decision?.rawYards ?? null };
      return;
    }
    if (!reply) {
      answerMark.current = { club: latest.current.decision?.clubId ?? null, yards: latest.current.decision?.adjustedYards ?? latest.current.decision?.rawYards ?? null };
      return;
    }
    const club = latest.current.decision?.clubId ?? null;
    const yards = latest.current.decision?.adjustedYards ?? latest.current.decision?.rawYards ?? null;
    if (answerMark.current.club === club && answerMark.current.yards === yards) return;
    answerMark.current = { club, yards };
    if (!reply.includes('from before the weather update'))
      setReply(reply + ' This answer is from before the weather update.');
  }, [contextKey, reply]);
  useFocusEffect(useCallback(() => () => {
    gate.current.stopped = true; speaker.current.stop(); stopCaddieSpeech(); stopEar();
    overlayOpen.current = false;
    endAskSession();
    turns.current = []; setReply(''); setPendingScore(null); setOpen(false);
  }, []));

  const insets = useSafeAreaInsets();
  const live = phase === 'listening' || phase === 'speaking';
  const session = askSession.current;
  const key = currentKey.current;
  const overlay = input.surface === 'sheet' || !open ? null : (
    <Modal transparent animationType="none" onRequestClose={closeTalk}>
    <View style={styles.bleed} accessibilityViewIsModal>
      <BlurView intensity={100} tint="dark" style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={styles.shade} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[styles.panel, { paddingTop: Math.max(insets.top, 12), paddingBottom: Math.max(insets.bottom, 12) }]}
      >
        <View style={styles.top}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close caddie"
            onPress={closeTalk}
            style={styles.close}
          >
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={prefs.handsFree ? 'Hands-free on' : 'Hands-free off'}
            onPress={() => prefs.setHandsFree(!prefs.handsFree)}
            style={styles.close}
          >
            <Text style={styles.closeText}>{prefs.handsFree ? 'Hands-free' : 'Hold to talk'}</Text>
          </Pressable>
        </View>
        <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 20 }}
          onLayout={(event) => {
            answerBox.current.view = event.nativeEvent.layout.height;
            syncMoreBelow();
          }}
          onContentSizeChange={(_width, height) => {
            answerBox.current.content = height;
            syncMoreBelow();
          }}
          onScroll={(event) => {
            const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
            answerBox.current.y = contentOffset.y;
            answerBox.current.content = contentSize.height;
            answerBox.current.view = layoutMeasurement.height;
            syncMoreBelow();
          }}
          scrollEventThrottle={16}>
        {sample ? <Text style={styles.sample}>{SAMPLE_ANSWER_LABEL}</Text> : null}
        <Waveform live={live} compact />
        <Text style={styles.kicker}>{phase === 'listening' ? 'Listening' : phase === 'thinking' ? 'Thinking' : 'You'}</Text>
        <Text style={styles.heard}>{transcript || voiceHint || 'Hold Ask, or type it.'}</Text>
        <Text style={styles.kicker}>Caddie</Text>
        {reply ? <YardageLine text={reply} /> : <Text style={styles.reply}> </Text>}
        </ScrollView>
        {offerYards != null && (
          <Pressable accessibilityRole="button" accessibilityLabel={`Use ${offerYards} yards`}
            onPress={() => {
              const yards = offerYards;
              setOfferYards(null);
              appliedYards.current = yards;
              latest.current.onUseYards?.(yards);
              setReply(`Your number, ${yards} yards.`);
            }}
            style={{ minHeight: 48, justifyContent: 'center', backgroundColor: '#8AC926', borderRadius: 12, padding: 8 }}>
            <Text style={{ color: '#0B1F3A', textAlign: 'center', fontWeight: '800' }}>{`Use ${offerYards} yards`}</Text>
          </Pressable>
        )}
        {moreBelow ? <Text style={styles.kicker}>More of the answer is below</Text> : null}
        {decision.status !== 'restricted' && decision.scope.courseId !== 'unknown' && (
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {[decision.clubLabel ? 'Why that club?' : 'Club pick', ...(input.courseWeather ? ['Wind check'] : []), 'My score'].map(label => (
              <Pressable key={label} accessibilityRole="button" accessibilityLabel={label}
                style={{ minHeight: 46, flex: 1, justifyContent: 'center', padding: 4, backgroundColor: '#203751', borderRadius: 12 }}
                onPress={() => void ask(label, 'typed')}>
                <Text style={{ fontSize: 14, color: '#FFFFFF', textAlign: 'center', fontWeight: '700' }}>{label}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {typed ? (
          <View style={styles.typeRow}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Ask your caddie…"
              placeholderTextColor="rgba(255,255,255,0.55)"
              style={styles.input}
              accessibilityLabel="Typed ask"
              onSubmitEditing={() => {
                if (!overlayOpen.current || askSession.current !== session || currentKey.current !== key) return;
                const text = draft;
                setDraft('');
                void ask(text, 'typed');
              }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send question"
              onPress={() => {
                if (!overlayOpen.current || askSession.current !== session || currentKey.current !== key) return;
                const text = draft;
                setDraft('');
                void ask(text, 'typed');
              }}
              style={styles.send}
            >
              <Text style={styles.sendText}>Send</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Talk"
            onPressIn={() => {
              move('barge');
              void tick();
              void startEar();
            }}
            style={styles.mic}
          >
            <Text style={styles.micText}>Talk</Text>
          </Pressable>
        )}
      </KeyboardAvoidingView>
    </View>
    </Modal>
  );

  const confirmation = pendingScore ? <Modal transparent animationType="none" onRequestClose={() => setPendingScore(null)}>
    <View style={{ flex: 1, justifyContent: 'center', padding: 16, backgroundColor: '#000B' }}>
      <View style={{ backgroundColor: '#0B1F3A', padding: 16, borderRadius: 16, gap: 12 }}>
        <Text style={styles.heard}>{`Confirm hole ${pendingScore.hole}`}</Text>
        <Text style={styles.heard}>{pendingScore.actions.map(action => [action.strokes != null ? `${action.strokes} strokes` : '', action.putts != null ? `${action.putts} putts (separate)` : ''].filter(Boolean).join(' · ')).join(', ')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Confirm score" style={styles.close} onPress={() => {
          if (pendingScore.key === currentKey.current) apply(pendingScore.actions);
          setPendingScore(null);
        }}><Text style={styles.closeText}>Confirm score</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Cancel score" style={styles.close} onPress={() => setPendingScore(null)}><Text style={styles.closeText}>Cancel</Text></Pressable>
      </View>
    </View>
  </Modal> : null;
  return { isOpen: open, overlay: <>{overlay}{confirmation}</>, open: openTalk, close: closeTalk, phase, transcript, reply, sample, typed, draft, setDraft, askKind, voiceHint, askFocus, ask };
}

const styles = StyleSheet.create({
  bleed: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 80,
  },
  shade: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(4,10,24,0.97)',
  },
  panel: { flex: 1, paddingHorizontal: 12, gap: 8 },
  top: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  close: { minWidth: 56, minHeight: 56, justifyContent: 'center' },
  closeText: { color: '#FFFFFF', fontFamily: font.family, fontSize: type.body, fontWeight: '700' },
  sample: { color: '#8AC926', fontFamily: font.family, fontSize: type.caption, fontWeight: '700' },
  wave: { height: 78, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  waveCompact: { height: 28 },
  bar: { width: 8, borderRadius: 4, backgroundColor: '#FFFFFF' },
  kicker: { color: 'rgba(255,255,255,0.62)', fontFamily: font.family, fontSize: type.caption, fontWeight: '700', letterSpacing: 0.6 },
  heard: { color: '#FFFFFF', fontFamily: font.family, fontSize: 22, lineHeight: 28, fontWeight: '700' },
  reply: { color: '#FFFFFF', fontFamily: font.family, fontSize: 28, lineHeight: 34, fontWeight: '700' },
  yards: { fontSize: 40, lineHeight: 44 },
  typeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 'auto', width: '100%' },
  input: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    minHeight: 56,
    borderRadius: 16,
    paddingHorizontal: 14,
    color: '#FFFFFF',
    backgroundColor: 'rgba(255,255,255,0.08)',
    fontFamily: font.family,
    fontSize: type.body,
  },
  send: { width: 56, height: 56, flexShrink: 0, borderRadius: 16, backgroundColor: '#8AC926', alignItems: 'center', justifyContent: 'center' },
  sendText: { color: '#0B1F3A', fontFamily: font.family, fontSize: type.body, fontWeight: '800' },
  mic: {
    marginTop: 'auto',
    minHeight: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#C8102E',
  },
  micText: { color: '#FFFFFF', fontFamily: font.family, fontSize: 20, fontWeight: '700' },
});
