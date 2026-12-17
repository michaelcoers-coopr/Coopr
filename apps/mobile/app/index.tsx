import { tick } from '../src/haptics';
import { RoundCard } from '../src/home/round-card';
import { newestFirst } from '../src/home/history';
import { type ComponentRef, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useActiveAdvicePolicy } from '../src/round-policy';
import { useDecision } from '../src/caddie-decision-view';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { router, Stack, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { adviceMode, buildTalkContext } from '@coopr/engine';
import { colors, font, type } from '@coopr/tokens';
import { requestTalk, SAMPLE_ANSWER_LABEL } from '../src/talk-client';
import { readArchive } from '../src/analysis/archive';
import { formatToPar, homeRoundSummary } from '../src/analysis/home-rounds';
import { readDevice, subscribeDevice } from '../src/device-store';
import { useDisplayFace } from '../src/design/display-font';
import { useLocalStore } from '../src/local-store';
import { readCourseWeather, type CourseWeather } from '../src/auburn-weather';
import { FittedCover, auburnRender } from '../src/auburn-renders';
import { AppTabs, NavigationList, NavigationRow } from '../src/home/tabs';
import { homeRounds, type HomeRound } from '../src/home/rounds';

export default function HomeScreen() {
  const { onboarded } = useLocalStore();
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    if (!onboarded) {
      router.replace('/onboard');
      return;
    }
    setFocused(true);
    return () => setFocused(false);
  }, [onboarded]));

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <Stack.Screen options={{ headerShown: false }} />
      {focused && onboarded ? <HomeContent /> : null}
    </View>
  );
}

function HomeContent() {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const { displayName } = useLocalStore();
  const who = displayName.trim();
  const display = useDisplayFace();
  const insets = useSafeAreaInsets();
  const { height, width, fontScale } = useWindowDimensions();
  const snapshot = useSyncExternalStore(subscribeDevice, readDevice, readDevice);
  const rounds = homeRounds(snapshot);
  const selected = rounds.length === 1 ? rounds[0] : undefined;
  const policy = useActiveAdvicePolicy();
  const archive = readArchive();
  const summary = homeRoundSummary(archive);
  const rows = newestFirst(archive).slice(0, 3);
  const checked = useDecision({
    scope: {
      roundId: selected?.roundId ?? 'home', courseId: selected?.courseId ?? 'unknown',
      hole: selected?.hole ?? 0, tee: selected?.tee ?? '', targetId: 'unknown', profileRevision: '',
    },
    policy, metric: 'carry', distanceInput: null,
  });
  const showCover = height >= 700 && selected?.courseId === 'auburn' && selected.par != null && policy.mode === 'practice';
  const weather = policy.mode === 'practice' ? selected?.weather : null;
  const weatherKey = JSON.stringify([weather, selected?.hole, selected?.roundId, policy.mode]);
  const askKey = JSON.stringify([checked.key, rounds, policy.mode]);
  const stacked = width < 360 || fontScale > 1.15;
  const canStart = !snapshot.auburnOpen || !snapshot.highCedarsOpen;

  return (
    <>
      <ScrollView ref={scroll} style={styles.scroll} contentContainerStyle={[styles.body, { paddingTop: insets.top + 16 }]}
        automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View>
            <Text accessibilityRole="header" style={[styles.wordmark, { fontFamily: display }]}>COOPR</Text>
            <View style={styles.rule} />
          </View>
          {who ? <Text numberOfLines={1} style={styles.who}>{who}</Text> : null}
        </View>
        {!rounds.length && height >= 700 && policy.mode === 'practice' &&
          <View style={[styles.hero, { borderRadius: 20, overflow: 'hidden' }]}>
            <FittedCover source={auburnRender(1)} label="Auburn, first hole illustration" />
          </View>}
        {rounds.length > 1 ? <Text style={styles.kicker}>YOUR ROUNDS IN PROGRESS</Text> : null}
        {rounds.map(round => (
          <Pressable key={round.courseId} accessibilityRole="button"
            accessibilityLabel={`Resume ${round.name}, hole ${round.hole}${round.tee ? ', ' + round.tee + ' tees' : ''}`}
            accessibilityHint="Return to this hole"
            onPress={() => { void tick(); router.push(round.route); }} style={({ pressed }) => [styles.resume, pressed && styles.dim]}>
            {showCover ? <View style={styles.hero}>
              <FittedCover source={auburnRender(round.hole)} label={`Auburn, hole ${round.hole}`} />
            </View> : null}
            <View style={styles.resumeBody}>
              <View style={styles.resumeTop}>
                <Text style={styles.resumeLabel}>RESUME ROUND</Text>
                <Text accessible={false} style={styles.resumeArrow}>→</Text>
              </View>
              <Text style={[styles.course, styles.light, { fontFamily: display }]}>{round.name}</Text>
              <Text style={[styles.meta, styles.light]}>{[
                `Hole ${round.hole}`, round.par != null && `Par ${round.par}`,
                round.tee && `${round.tee} tees`, round.toPar != null && formatToPar(round.toPar),
              ].filter(Boolean).join(' · ')}</Text>
            </View>
          </Pressable>
        ))}
        {Object.keys(snapshot.courseOpen ?? {}).some(id => !rounds.some(round => round.courseId === id)) ?
          <Text style={styles.meta}>A saved course is unavailable. Your round is still here. Check All courses to reopen it when available.</Text> : null}
        {weather ? <Weather key={weatherKey} {...weather} /> : null}
        <View style={styles.card}>
          {canStart ? <>
            <Text accessibilityRole="header" style={styles.kicker}>{rounds.length ? 'START ANOTHER ROUND' : 'START A ROUND'}</Text>
            <View style={stacked ? styles.stack : styles.playRow}>
              {!snapshot.auburnOpen ? <Pressable accessibilityRole="button" accessibilityLabel="Play Auburn" onPress={() => router.push('/auburn')} style={[styles.primary, !stacked && styles.playHit]}>
                <Text style={styles.primaryText}>Auburn</Text>
              </Pressable> : null}
              {!snapshot.highCedarsOpen ? <Pressable accessibilityRole="button" accessibilityLabel="Play High Cedars" onPress={() => router.push('/cedars')} style={[styles.primary, !stacked && styles.playHit]}>
                <Text style={styles.primaryText}>High Cedars</Text>
              </Pressable> : null}
            </View>
          </> : <Text style={styles.meta}>Finish a saved round to start another at that course.</Text>}
          <Pressable accessibilityRole="button" accessibilityLabel="All courses" onPress={() => router.push('/courses')} style={styles.secondary}>
            <Text style={styles.secondaryText}>All courses</Text>
          </Pressable>
        </View>
        <HomeAsk key={askKey} selected={selected} policy={policy} decision={checked.decision} />
        {process.env.EXPO_PUBLIC_FOUNDER_TOOLS === '1' && adviceMode(policy) === 'practice' ? <>
          <Text accessibilityRole="header" style={styles.kicker}>PRACTICE</Text>
          <View style={fontScale > 1.15 ? styles.stack : styles.playRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="Swing Lab" accessibilityHint="Review a swing video"
              onPress={() => router.push('/swing')} style={[styles.tool, fontScale <= 1.15 && styles.playHit]}>
              <Text style={styles.toolTitle}>Swing Lab</Text>
              <Text style={styles.toolDetail}>Review video</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="TrackMan & distances" accessibilityHint="Import shots or add a measured carry"
              onPress={() => router.push('/bag/distances')} style={[styles.tool, fontScale <= 1.15 && styles.playHit]}>
              <Text style={styles.toolTitle}>TrackMan</Text>
              <Text style={styles.toolDetail}>Add distances</Text>
            </Pressable>
          </View>
        </> : null}
        <View style={stacked ? styles.stack : styles.recentHeading}>
          <Text accessibilityRole="header" style={styles.kicker}>RECENT ROUNDS</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="View all rounds"
            onPress={() => router.replace('/rounds')} style={({ pressed }) => [styles.allRounds, pressed && styles.dim]}>
            <Text style={styles.allRoundsText}>View all rounds</Text>
          </Pressable>
        </View>
        {rows.length === 0 ? <Text style={styles.meta}>No rounds yet. Your first one lands here.</Text> : null}
        {rows.map(round => <RoundCard key={round.id} round={round} dark />)}
        {summary.trend != null ? (
          <View style={styles.card}>
            <Text style={styles.kicker}>LAST 3 TO PAR</Text>
            <Text style={[styles.course, { fontFamily: display }]}>{summary.trend}</Text>
            {summary.disclaimer ? <Text style={styles.tileDisclaimer}>{summary.disclaimer}</Text> : null}
          </View>
        ) : null}
        <Text accessibilityRole="header" style={styles.kicker}>TOOLS</Text>
        <NavigationList>
          <NavigationRow label="Full tools: GPS, voice, shot marks" onPress={() => router.push('/play')} />
          <NavigationRow label="Foursome games" onPress={() => router.push('/games')} />
          <NavigationRow label="Analysis" onPress={() => router.push('/analysis')} />
        </NavigationList>
      </ScrollView>
      <AppTabs current="play" onReselect={() => scroll.current?.scrollTo({ y: 0, animated: false })} />
    </>
  );
}

function Weather({ latitude, longitude }: { latitude: number; longitude: number }) {
  const [sky, setSky] = useState<CourseWeather | null>(null);
  useEffect(() => {
    let active = true;
    const update=()=>void readCourseWeather(latitude, longitude).then(next => { if (active) setSky(next); });
    update();
    const timer=setInterval(update,300000);
    return () => { active = false;clearInterval(timer); };
  }, [latitude, longitude]);
  if (!sky?.available) return null;
  return <Pressable accessibilityRole="link" accessibilityHint="Open weather source"
    onPress={() => void Linking.openURL('station' in sky ? sky.attribution.legalUrl : 'https://weatherkit.apple.com/legal-attribution.html').catch(()=>{})} style={styles.row}>
    <Text style={styles.meta}>{`${"station" in sky ? "NWS "+sky.station : "Apple Weather"} · ${Math.round(sky.temperatureF)}° · ${Math.round(sky.windMph)} mph`}</Text>
  </Pressable>;
}

// A change of round, policy or focus unmounts this request scope and its sample disclosure.
function HomeAsk({ selected, policy, decision }: {
  selected?: HomeRound;
  policy: ReturnType<typeof useActiveAdvicePolicy>;
  decision: ReturnType<typeof useDecision>['decision'];
}) {
  const { fontScale } = useWindowDimensions();
  const [asking, setAsking] = useState(false);
  const [askOn, setAskOn] = useState(false);
  const [askDraft, setAskDraft] = useState('');
  const [askReply, setAskReply] = useState<string | null>(null);
  const [askSample, setAskSample] = useState(false);
  const requestNumber = useRef(0);
  useEffect(() => () => { requestNumber.current++; }, []);
  const clear = () => {
    requestNumber.current++;
    setAsking(false);
    setAskDraft('');
    setAskReply(null);
    setAskSample(false);
  };
  const sendAsk = () => {
    const text = askDraft.trim();
    if (!text || asking) return;
    clear();
    setAsking(true);
    const sequence = requestNumber.current;
    const context = buildTalkContext({
      policy, decision, hole: selected?.hole ?? 0, par: selected?.par ?? null,
      atTee: false, gpsYards: null, profiles: [], scoreStrokes: selected?.score ?? null,
      cardLine: selected ? `${selected.name} · Hole ${selected.hole}` : null,
    });
    void requestTalk(text, context).then(reply => {
      if (requestNumber.current !== sequence) return;
      setAsking(false);
      setAskReply(reply.tools.some(tool => tool.action != null) ? 'Open your round to record scores or shots.' : reply.line);
      setAskSample(reply.mode === 'sample');
    }).catch(() => {
      if (requestNumber.current !== sequence) return;
      setAsking(false);
      setAskDraft(text);
      setAskReply('The caddie couldn’t answer. Try again.');
    });
  };
  return <>
    <View style={fontScale > 1.15 ? styles.stack : styles.playRow}>
      <Pressable accessibilityRole="button" accessibilityLabel="Ask the caddie" accessibilityState={{ expanded: askOn }}
        onPress={() => { clear(); setAskOn(!askOn); }} style={[styles.secondary, fontScale <= 1.15 && styles.askHit, askOn && styles.activeAsk]}>
        <Text style={styles.secondaryText}>Ask the caddie</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Bag" onPress={() => router.push('/bag')} style={[styles.secondary, fontScale <= 1.15 && styles.playHit]}>
        <Text style={styles.secondaryText}>Bag</Text>
      </Pressable>
    </View>
    {askOn ? <View style={styles.card}>
      <TextInput accessibilityLabel="Ask" autoFocus returnKeyType="send" editable={!asking} value={askDraft} onChangeText={setAskDraft} onSubmitEditing={sendAsk}
        placeholder={selected ? `Ask about hole ${selected.hole}` : 'Ask about golf'}
        maxLength={500} placeholderTextColor={colors.muted} style={styles.input} />
      <Pressable accessibilityRole="button" accessibilityLabel="Send" disabled={asking || !askDraft.trim()}
        accessibilityState={{ busy: asking, disabled: asking || !askDraft.trim() }}
        onPress={sendAsk} style={[styles.primary, (!askDraft.trim() || asking) && styles.quiet]}>
        <Text accessibilityLiveRegion="polite" style={styles.primaryText}>{asking ? 'Asking…' : 'Send'}</Text>
      </Pressable>
      {askReply ? <Text accessibilityLiveRegion="polite" style={styles.meta}>{askReply}</Text> : null}
      {askSample ? <Text style={styles.meta}>{SAMPLE_ANSWER_LABEL}</Text> : null}
    </View> : null}
  </>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#091B31' },
  scroll: { flex: 1 },
  rule: { height: 3, width: 56, backgroundColor: colors.red },
  dim: { opacity: 0.78 },
  quiet: { backgroundColor: '#ADC1D7' },
  askHit: { flex: 1.6 },
  activeAsk: { borderColor: colors.white },
  recentHeading: { minHeight: 56, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  allRounds: { alignItems: 'center', backgroundColor: '#152F4D', borderRadius: 14, paddingHorizontal: 14, minHeight: 56, minWidth: 56, justifyContent: 'center' },
  allRoundsText: { color: '#BCED48', fontFamily: font.family, fontSize: 15, fontWeight: '700', letterSpacing: 0.2 },
  resumeTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  resumeArrow: { color: '#BCED48', fontSize: 23, lineHeight: 24, fontWeight: '600' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  wordmark: { fontSize: 40, color: colors.white },
  hero: { height: 120 },
  resume: { backgroundColor: '#132E4C', borderRadius: 24, overflow: 'hidden' },
  resumeBody: { padding: 18, gap: 4 },
  resumeLabel: { flexShrink: 1, color: '#BCED48', fontFamily: font.family, fontSize: 13, fontWeight: '800', letterSpacing: 1 },
  light: { color: colors.white },
  stack: { gap: 8 },
  body: { padding: 16, paddingBottom: 36, gap: 14 },
  who: { flexShrink: 1, color: colors.white, fontFamily: font.family, fontSize: type.body, fontWeight: '700' },
  card: { backgroundColor: '#132E4C', borderRadius: 24, padding: 16, gap: 8, borderWidth: 1, borderColor: '#294663' },
  tool: { minHeight: 72, paddingHorizontal: 12, paddingVertical: 10, justifyContent: 'center', borderRadius: 16, backgroundColor: '#132E4C', borderWidth: 1, borderColor: '#294663', gap: 3 },
  toolTitle: { fontFamily: font.family, color: colors.white, fontSize: 18, fontWeight: '800' },
  toolDetail: { fontFamily: font.family, color: '#ADC1D7', fontSize: 14, fontWeight: '500' },
  kicker: { color: '#ADC1D7', fontFamily: font.family, fontSize: 13, fontWeight: '800', letterSpacing: 0.8 },
  course: { color: colors.white, fontSize: 42, lineHeight: 46 },
  meta: { color: colors.white, fontFamily: font.family, fontSize: 17, lineHeight: 24 },
  tileDisclaimer: { color: '#ADC1D7', fontFamily: font.family, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  playRow: { flexDirection: 'row', gap: 8 },
  playHit: { flex: 1 },
  primary: { minHeight: 56, padding: 8, borderRadius: 16, backgroundColor: '#BCED48', alignItems: 'center', justifyContent: 'center' },
  primaryText: { textAlign: 'center', color: colors.navy, fontFamily: font.family, fontSize: type.body, fontWeight: '800' },
  secondary: { minHeight: 56, padding: 8, borderRadius: 16, borderWidth: 1, borderColor: '#294663', backgroundColor: '#132E4C', alignItems: 'center', justifyContent: 'center' },
  secondaryText: { textAlign: 'center', color: colors.white, fontFamily: font.family, fontSize: type.body, fontWeight: '800' },
  row: { minHeight: 56, justifyContent: 'center' },
  input: { minHeight: 56, borderRadius: 12, borderWidth: 1, borderColor: '#294663', paddingHorizontal: 12, color: colors.white, fontFamily: font.family, fontSize: 17 },
});
