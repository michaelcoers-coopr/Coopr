import { SpokenAside } from '../listen-to-pick';
import { NoteEditor } from './note-editor';
import { VoiceOptions } from '../speech/options';
import { useAutoCaddieCall } from '../speech/use-auto-call';
import { cardShotYards, displayAim } from '../speech/auto-call';
import { setCaddieMuted, speakCaddieClips, stopCaddieSpeech } from '../speech/playback';
import { readCaddieTalk } from '../speech/uncle-dan/read-talk';
import { planReaction } from '../speech/uncle-dan/planner';
import { useAutoNext } from './auto-next';
import { ShotPlanner } from './shot-planner';
import type { CourseKey } from '@coopr/course';
import { usePanelLifetime, WhyIsOpen } from './panel-lifetime';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ScoreMark } from './model';
import type { Recap } from './recap';

export type YardageSource = 'Card' | 'GPS' | 'Manual';

export interface HoleShellProps {
  background: ReactNode;
  plannerCourse?: CourseKey;
  onUseTeePlan?: (plan: import('@coopr/engine').TeePlan) => void;
  pauseAdvance?: boolean;
  /** View selector. Omitted when the hole has only one plate. */
  overlay?: ReactNode | ((top: number) => ReactNode);
  terrain?: ReactNode;
  courseName: string;
  hole: number;
  par: number;
  teeName: string;
  yardage: number | null;
  yardageSource: YardageSource;
  playsLike: number | null;
  elevationFt?: number | null;
  headwindMph?: number | null;
  windMph?: number | null;
  hazardKind?: string | null;
  hazardSide?: string | null;
  hazardCarry?: number | null;
  weatherLabel: string;
  weatherSource?: string;
  onWeather?: () => void;
  canEnterDistance?: boolean;
  caddieLine: string;
  caddieReason?: string;
  strategy?: ReactNode;
  scorecard?: Recap;
  strokes: number | null;
  onScore: (next: number | null, target?: number) => void;
  revision?: ScoreMark | null;
  onRevert?: () => void;
  onHome?: () => void;
  onSelectHole?: (hole: number) => void;
  onTools?: () => void;
  roundId?: string;
  handicap?: number | null;
  pick?: import('@coopr/engine').CaddieDecision['pick'];
  gps?: import('../events/green').GlanceGreen | null;
  gpsAt?: number | null;
  gpsOn?: boolean;
  toggleGps?: () => void;
  /** A usable GPS fix was rejected because it is not on this hole. */
  gpsOffHole?: boolean;
  askOpen?: boolean;
  onAsk?: () => void;
  onPrevious?: () => void;
  onTee?: () => void;
  onExit: () => void;
  onNext: () => void;
  nextLabel: string;
  credit?: string;
  notes?: ReactNode;
  saveFailed?: boolean;
  onRetrySave?: () => void;
}

function buzz(kind: 'score' | 'undo' | 'next') {
  if (Platform.OS === 'web') return;
  const pending =
    kind === 'undo'
      ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
      : Haptics.impactAsync(
          kind === 'next' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light,
        );
  void pending.catch(() => undefined);
}

import { Action, TonePicker, s, navy, lime, paper } from '../clubhouse';
import { OFF_HOLE_GPS_COPY } from '../events/green';
import { useBanter } from './use-banter';
import { StatusBar } from 'expo-status-bar';
import { KeyboardAvoidingView } from 'react-native';
import { router } from 'expo-router';
type Panel = 'more' | 'notes' | 'score' | 'holes' | 'pick' | null;
export function HoleShell(p: HoleShellProps) {
  const { height, width } = useWindowDimensions();
  const small = height < 660 || width <= 340;
  const edge = useSafeAreaInsets();
  const [panel, set] = useState<Panel>(null),
    [plan, show] = useState(false);
  const [correct, select] = useState<number | null>(null);
  const banter = useBanter(p.plannerCourse ?? '', p.roundId ?? '', p.hole, p.scorecard);
  const auto = useAutoNext(
    p.plannerCourse,
    p.hole,
    p.strokes != null,
    !!(panel || p.pauseAdvance || plan || p.saveFailed),
    p.onNext,
  );
  const why = usePanelLifetime(panel === 'pick');
  const close = () => {
    if (panel === 'pick' && !why.finish()) return;
    set(null);
  };
  const commitPlan = p.onUseTeePlan;
  const applyPlan = useCallback((pair: import('@coopr/engine').TeePlan) => {
    commitPlan?.(pair);
    show(false);
  }, [commitPlan]);
  const go = (fn: () => void) => {
    close();
    fn();
  };
  const pick = p.pick;
  // One shot yardage for the card and the automatic line. GPS keeps the live
  // center. A card or manual shot uses the adjusted yards when conditions apply.
  const cardYards = cardShotYards({
    gpsCenter: p.gps?.center ?? null,
    playsLike: p.playsLike,
    yardage: p.yardage,
  });
  const playback = useAutoCaddieCall({
    hole: p.hole,
    pick: pick ? { label: pick.label, yards: pick.yards, aim: pick.aim, fromTee: pick.fromTee, metric: pick.metric } : null,
    source: p.yardageSource,
    gpsYards: p.gps?.center ?? null,
    gpsAt: p.gpsAt ?? null,
    gpsOn: p.gpsOn,
    gpsOffHole: p.gpsOffHole,
    askOpen: p.askOpen,
    scoreOpen: panel === 'score',
    scored: p.strokes != null,
    screenYards: cardYards,
    tee: p.teeName,
    par: p.par,
    atTee: pick?.fromTee ?? null,
    active: true,
    roundId: p.roundId,
    rawYards: p.yardage,
    playsLike: p.playsLike,
    elevationFt: p.elevationFt,
    headwindMph: p.headwindMph,
    windMph: p.windMph,
    hazardKind: p.hazardKind,
    hazardSide: p.hazardSide,
    hazardCarry: p.hazardCarry,
    layup: pick?.aim === 'Lay-up estimate' || pick?.aim === 'Tentative lay-up estimate',
  });
  const scoreHole = correct ?? p.hole;
  const lastScore = useRef<string | null>(null);
  useEffect(() => {
    const talk = readCaddieTalk();
    const key = [p.roundId ?? '', p.hole, p.strokes ?? 'none'].join(':');
    if (p.strokes == null) {
      lastScore.current = key;
      return;
    }
    if (lastScore.current === key) return;
    const previous = lastScore.current;
    lastScore.current = key;
    if (previous == null) return;
    const planned = planReaction({
      mode: talk,
      scored: p.strokes != null,
      hole: p.hole,
      card: p.scorecard,
    });
    if (planned.plan?.clipIds.length) {
      void speakCaddieClips(planned.plan.clipIds, planned.plan.fallbackText || 'Score entered.');
    }
  }, [p.hole, p.roundId, p.scorecard, p.strokes]);
  const row = p.scorecard?.rows.find((r) => r.number === scoreHole);
  const par = row?.par ?? p.par;
  const source =
    p.gpsOffHole && p.yardageSource === 'Card'
      ? OFF_HOLE_GPS_COPY
      : p.yardageSource === 'Card' ? 'Card yardage' : p.yardageSource === 'GPS' ? 'GPS · estimated' : 'Your shot';
  useEffect(() => {
    set(null);
    show(false);
    select(null);
  }, [p.plannerCourse, p.roundId, p.hole, p.teeName]);
  const score = (n: number | null) => {
    if (n !== row?.strokes) buzz('score');
    p.onScore(n, scoreHole);
    set(correct ? 'holes' : null);
    select(null);
  };
  const stat = (label: string, n: number | null, main = false) => (
    <View style={{ alignItems: 'center', flexShrink: 1 }}>
      <Text style={s.body}>{label}</Text>
      <Text
        style={[s.title, { fontSize: main ? 46 : 34, lineHeight: main ? 50 : 42, color: main ? lime : paper }]}
      >
        {n ?? '—'}
      </Text>
    </View>
  );
  const dock = (text: string, fn: () => void, bright = false, label = text) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={fn}
      style={({ pressed }) => ({
        backgroundColor: bright ? lime : '#193955',
        flex: 1,
        minHeight: 54,
        borderRadius: 13,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.76 : 1,
      })}
    >
      <Text style={{ color: bright ? navy : paper, fontSize: 17, fontWeight: '800' }}>{text}</Text>
    </Pressable>
  );
  return (
    <View style={[s.page, { paddingTop: edge.top, paddingBottom: Math.max(7, edge.bottom) }]}>
      <StatusBar style="light" />
      <View style={{ paddingHorizontal: 12, paddingVertical: small ? 5 : 10, gap: 5 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Holes and scorecard"
          onPress={() => set('holes')}
          style={[s.row, { minHeight: 44, justifyContent: 'space-between' }]}
        >
          <Text style={s.title}>#{p.hole}</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{p.courseName} ⌄</Text>
            <Text style={s.body}>
              Par {p.par}
              {p.handicap != null ? ' · HCP ' + p.handicap : ''}
            </Text>
          </View>
          {!p.gps && (
            <Text testID="yardage" style={[s.title, { color: lime, fontSize: small ? 42 : 50, lineHeight: 54 }]}>
              {cardYards == null ? '—' : Math.round(cardYards)}
            </Text>
          )}
        </Pressable>
        {p.gps && (
          <View testID="yardage" style={[s.row, { justifyContent: 'space-around' }]}>
            {stat('Front', p.gps.front)}
            {stat('Center', p.gps.center, true)}
            {stat('Back', p.gps.back)}
          </View>
        )}
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={s.body}>{p.teeName} tees</Text>
          <Text style={s.body}>{p.gpsOffHole && p.yardageSource === 'Card' ? source : source + ' · yd'}</Text>
        </View>
      </View>
      <View
        testID="hole-visual"
        style={{ flex: 1, overflow: 'hidden', marginHorizontal: 8, borderRadius: 20, backgroundColor: '#133E39' }}
      >
        {p.background}
        {!!p.credit && (
          <Text style={[s.body, { backgroundColor: navy, position: 'absolute', bottom: 0 }]}>{p.credit}</Text>
        )}
      </View>
      <View style={{ paddingHorizontal: 7, paddingTop: 7, gap: 7 }}>
        {p.saveFailed && <Action title="Not saved · Retry" onPress={() => p.onRetrySave?.()} />}
        <View style={{ backgroundColor: '#11304C', borderRadius: 18, padding: small ? 10 : 14, gap: 3 }}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Club advice"
              onPress={() => set('pick')}
              style={{ flex: 1, minHeight: 48 }}
            >
              <Text style={s.label}>
                {p.pick?.fromTee ? 'Tee plan' : 'Caddie'} · {pick ? (pick.aim === 'Tentative lay-up estimate' || pick.aim === 'Lay-up estimate' ? pick.aim : displayAim(pick, cardYards ?? pick.yards, { par: p.par, atTee: pick.fromTee })) : 'Your shot'}
              </Text>
              <Text testID="club-call" style={s.title}>
                {pick?.label ?? 'Set yards'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={playback.muted ? 'Unmute caddie' : 'Mute caddie'}
              accessibilityState={{ selected: playback.muted }}
              onPress={() => setCaddieMuted(!playback.muted)}
              style={{
                paddingHorizontal: 11,
                minHeight: 48,
                justifyContent: 'center',
                borderRadius: 14,
                backgroundColor: navy,
              }}
            >
              <Text style={s.label}>{playback.muted ? 'Muted' : playback.speaking ? 'Speaking' : 'Mute'}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="More"
              onPress={() => set('more')}
              style={{
                paddingHorizontal: 11,
                minHeight: 48,
                justifyContent: 'center',
                borderRadius: 14,
                backgroundColor: navy,
              }}
            >
              <Text style={s.label}>More</Text>
            </Pressable>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Why this club"
            onPress={() => set('pick')}
            style={{ minHeight: 46 }}
          >
            <Text testID="confidence" style={s.body}>
              {pick ? pick.yards + ' yd · ' + pick.basis : p.caddieLine}
            </Text>
            <Text style={[s.body, { flexShrink: 1 }]}>{pick?.reason ?? 'Add a distance in Bag.'}</Text>
            {!!banter.line && pick && (
              <Text testID="banter" style={[s.body, { color: '#D7F79C' }]}>
                {banter.line}
              </Text>
            )}
            {!!playback.error && (
              <Text accessibilityRole="alert" style={s.body}>
                {playback.error}
              </Text>
            )}
          </Pressable>
        </View>
        <View testID="dock" style={[s.row, { gap: 4 }]}>
          {dock(
            p.strokes == null ? 'Score' : '✓ ' + p.strokes,
            () => {
              select(null);
              set('score');
            },
            true,
            'Score',
          )}
          {dock('Notes', () => set('notes'))}
          {dock(
            p.nextLabel === 'Finish' ? 'Finish' : 'Next',
            () => {
              stopCaddieSpeech();
              buzz('next');
              p.onNext();
            },
            false,
            p.nextLabel,
          )}
          {dock('Exit', () => {
            stopCaddieSpeech();
            p.onExit();
          })}
        </View>
      </View>
      {panel === 'notes' && p.plannerCourse ? (
        <Modal visible onRequestClose={close}>
          <NoteEditor
            key={p.hole}
            slot={p.plannerCourse === 'auburn' ? 'auburnOpen' : 'highCedarsOpen'}
            hole={p.hole}
            cancel={close}
          />
        </Modal>
      ) : (
        panel && (
          <Modal visible transparent onRequestClose={close}>
            <KeyboardAvoidingView
              style={{
                flex: 1,
                justifyContent: 'flex-end',
                backgroundColor: '#020D1ACC',
                paddingTop: edge.top + 12,
              }}
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
              <View
                style={{
                  maxHeight: '100%',
                  backgroundColor: navy,
                  borderTopLeftRadius: 24,
                  borderTopRightRadius: 24,
                  paddingBottom: Math.max(edge.bottom, 8),
                }}
              >
                <View style={[s.row, { justifyContent: 'space-between', padding: 12 }]}>
                  <Text style={[s.title, { fontSize: 24 }]}>
                    {panel === 'holes'
                      ? 'Scorecard'
                      : panel === 'score'
                        ? 'Score · ' + scoreHole
                        : panel === 'pick'
                          ? 'Your shot'
                          : panel === 'notes'
                            ? 'Notes'
                            : 'More'}
                  </Text>
                  <Action title="Done" onPress={close} />
                </View>
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: panel === 'score' ? 8 : 24 }}
                >
                  {panel === 'score' && (
                    <>
                      <Text style={s.body}>Par {par} · Tap a score to save</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                        {Array.from({ length: 15 }, (_, i) => (
                          <Pressable
                            key={i}
                            accessibilityRole="button"
                            accessibilityLabel={'Save ' + (i + 1)}
                            style={{
                              width: '18%',
                              minHeight: 48,
                              borderRadius: 12,
                              backgroundColor: (row ? row.strokes : p.strokes) === i + 1 ? lime : '#183955',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                            onPress={() => score(i + 1)}
                          >
                            <Text
                              style={[s.body, { color: (row ? row.strokes : p.strokes) === i + 1 ? navy : paper }]}
                            >
                              {i + 1}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                      {!correct && (
                        <Action
                          title={banter.played === 'putts' ? 'Three-putt logged ✓' : 'I three-putted'}
                          onPress={() => banter.log(banter.played === 'putts' ? '' : 'putts')}
                        />
                      )}
                      {p.revision && p.onRevert && (
                        <Action title={'Undo hole ' + p.revision.hole} onPress={() => go(p.onRevert!)} />
                      )}
                      <Action title="Clear score" onPress={() => score(null)} />
                    </>
                  )}
                  {panel === 'holes' && (
                    <>
                      <Text style={s.label}>
                        {p.scorecard?.gross ?? 0} strokes · {p.scorecard?.scored ?? 0} scored
                      </Text>
                      {(
                        p.scorecard?.rows ??
                        Array.from({ length: 18 }, (_, i) => ({ number: i + 1, par: null, strokes: null }))
                      ).map((r) => (
                        <View key={r.number} style={s.row}>
                          {dock(
                            'Hole ' + r.number,
                            () => go(() => p.onSelectHole?.(r.number)),
                            r.number === p.hole,
                          )}
                          {dock(
                            'Edit · ' + (r.strokes ?? '—'),
                            () => {
                              select(r.number);
                              set('score');
                            },
                            false,
                            'Edit hole ' + r.number,
                          )}
                        </View>
                      ))}
                    </>
                  )}
                  {panel === 'more' && (
                    <>
                      {p.plannerCourse && <Action title="Plan shot" bright onPress={() => go(() => show(true))} />}
                      {p.onTee && <Action title={'Change tee · ' + p.teeName} onPress={() => go(p.onTee!)} />}
                      <Action title="Holes and scores" onPress={() => set('holes')} />
                      {p.toggleGps && (
                        <>
                          <Text style={s.body}>Location shows how far you are from the green while you play.</Text>
                          <Action title={p.gpsOn ? 'Stop GPS' : 'Use GPS'} onPress={() => go(p.toggleGps!)} />
                        </>
                      )}
                      {auto}
                      {!!p.weatherLabel && (
                        <Pressable
                          accessibilityRole="link"
                          style={{ minHeight: 44, justifyContent: 'center' }}
                          onPress={p.onWeather}
                        >
                          <Text style={s.body}>Weather · {p.weatherLabel} ↗</Text>
                        </Pressable>
                      )}
                      <Action title="Club and distances" onPress={() => set('pick')} />
                      {p.onAsk && <Action title="Ask COOPR" onPress={() => go(p.onAsk!)} />}
                      <TonePicker />
                      <VoiceOptions />
                      <Text style={s.body}>{p.caddieReason}</Text>
                      {!!p.pick && (
                        <Text style={s.body}>
                          We compare your in-play clubs with the yardage. Total includes roll. Check the carry over
                          trouble.
                        </Text>
                      )}
                    </>
                  )}
                  {panel === 'pick' && (
                    <>
                      <Text style={s.label}>{p.caddieLine}</Text>
                      <Text style={s.body}>{p.caddieReason}</Text>
                      <WhyIsOpen.Provider value={why.current}>
                        <SpokenAside.Provider value={banter.line}>{p.strategy}</SpokenAside.Provider>
                      </WhyIsOpen.Provider>
                      <Action title="Edit my bag" onPress={() => go(() => router.push('/bag'))} />
                      {p.plannerCourse && (
                        <>
                          <Text style={s.label}>What did you play?</Text>
                          {(
                            [
                              ['override', 'A different club'],
                              ['tight', 'Driver on a tight hole'],
                              ['water', 'Went for it over water'],
                            ] as const
                          ).map(([id, text]) => (
                            <Action
                              key={id}
                              bright={banter.played === id}
                              title={text}
                              onPress={() => go(() => banter.log(banter.played === id ? '' : id))}
                            />
                          ))}
                        </>
                      )}
                    </>
                  )}
                  {panel === 'notes' && p.notes}
                </ScrollView>
                {panel === 'score' && (
                  <View style={[s.row, { padding: 10 }]}>
                    {dock('Birdie', () => score(par - 1))}
                    {dock('Par', () => score(par), true)}
                    {dock('Bogey', () => score(par + 1))}
                  </View>
                )}
              </View>
            </KeyboardAvoidingView>
          </Modal>
        )
      )}
      {plan && p.plannerCourse && (
        <ShotPlanner
          visible
          course={p.plannerCourse}
          hole={p.hole}
          tee={p.teeName}
          onUseTeePlan={commitPlan && applyPlan}
          close={() => show(false)}
        />
      )}
    </View>
  );
}
