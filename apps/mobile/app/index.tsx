import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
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
import { AppTabs } from '../src/home/tabs';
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
      <StatusBar style="dark" />
      <Stack.Screen options={{ headerShown: false }} />
      {focused && onboarded ? <HomeContent /> : null}
    </View>
  );
}

function HomeContent() {
  const { displayName } = useLocalStore();
  const who = displayName.trim();
  const display = useDisplayFace();
  const insets = useSafeAreaInsets();
  const { height, width, fontScale } = useWindowDimensions();
  const snapshot = useSyncExternalStore(subscribeDevice, readDevice, readDevice);
  const rounds = homeRounds(snapshot);
  const selected = rounds.length === 1 ? rounds[0] : undefined;
  const policy = useActiveAdvicePolicy();
  const summary = homeRoundSummary(readArchive());
  const rows = [...summary.rows].reverse().slice(0, 3);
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
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.body, { paddingTop: insets.top + 16 }]}
        automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={[styles.wordmark, { fontFamily: display }]}>COOPR</Text>
          {who ? <Text numberOfLines={1} style={styles.who}>{who}</Text> : null}
        </View>
        {rounds.length > 1 ? <Text style={styles.kicker}>YOUR ROUNDS IN PROGRESS</Text> : null}
        {rounds.map(round => (
          <Pressable key={round.courseId} accessibilityRole="button"
            accessibilityLabel={`Resume ${round.name}, hole ${round.hole}${round.tee ? ', ' + round.tee + ' tees' : ''}`}
            onPress={() => router.push(round.route)} style={styles.resume}>
            {showCover ? <View style={styles.hero}>
              <FittedCover source={auburnRender(round.hole)} label={`Auburn, hole ${round.hole}`} />
            </View> : null}
            <View style={styles.resumeBody}>
              <Text style={styles.resumeLabel}>RESUME ROUND</Text>
              <Text style={[styles.course, styles.light, { fontFamily: display }]}>{round.name}</Text>
              <Text style={[styles.meta, styles.light]}>{[
                `Hole ${round.hole}`, round.par != null && `Par ${round.par}`,
                round.tee && `${round.tee} tees`, round.toPar != null && formatToPar(round.toPar),
              ].filter(Boolean).join(' · ')}</Text>
            </View>
          </Pressable>
        ))}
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
        {adviceMode(policy) === 'practice' ? <>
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
        <Text accessibilityRole="header" style={styles.kicker}>RECENT ROUNDS</Text>
        {rows.length === 0 ? <Text style={styles.meta}>No rounds yet. Your first one lands here.</Text> : null}
        {rows.map(row => (
          <Pressable key={row.id} accessibilityRole="button" onPress={() => router.replace('/rounds')} style={styles.row}>
            <Text style={styles.meta}>{[row.courseName, row.playedOn, row.gross != null && `${row.gross} strokes`, row.toPar != null && formatToPar(row.toPar)].filter(Boolean).join(' · ')}</Text>
          </Pressable>
        ))}
        {summary.trend != null ? (
          <View style={styles.card}>
            <Text style={styles.kicker}>LAST 3 TO PAR</Text>
            <Text style={[styles.course, { fontFamily: display }]}>{summary.trend}</Text>
            {summary.disclaimer ? <Text style={styles.tileDisclaimer}>{summary.disclaimer}</Text> : null}
          </View>
        ) : null}
        <Pressable accessibilityRole="button" onPress={() => router.replace('/rounds')} style={styles.secondary}>
          <Text style={styles.secondaryText}>View all rounds</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.kicker}>TOOLS</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Full tools: GPS, voice, shot marks" onPress={() => router.push('/play')} style={styles.secondary}>
          <Text style={styles.secondaryText}>Full tools: GPS, voice, shot marks</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Foursome games" onPress={() => router.push('/games')} style={styles.secondary}>
          <Text style={styles.secondaryText}>Foursome games</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Analysis" onPress={() => router.push('/analysis')} style={styles.secondary}>
          <Text style={styles.secondaryText}>Analysis</Text>
        </Pressable>
      </ScrollView>
      <AppTabs current="play" />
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
  const [askOn, setAskOn] = useState(false);
  const [askDraft, setAskDraft] = useState('');
  const [askReply, setAskReply] = useState<string | null>(null);
  const [askSample, setAskSample] = useState(false);
  const requestNumber = useRef(0);
  useEffect(() => () => { requestNumber.current++; }, []);
  const clear = () => {
    requestNumber.current++;
    setAskDraft('');
    setAskReply(null);
    setAskSample(false);
  };
  const sendAsk = () => {
    const text = askDraft.trim();
    if (!text) return;
    clear();
    const sequence = requestNumber.current;
    const context = buildTalkContext({
      policy, decision, hole: selected?.hole ?? 0, par: selected?.par ?? null,
      atTee: false, gpsYards: null, profiles: [], scoreStrokes: selected?.score ?? null,
      cardLine: selected ? `${selected.name} · Hole ${selected.hole}` : null,
    });
    void requestTalk(text, context).then(reply => {
      if (requestNumber.current !== sequence) return;
      setAskReply(reply.tools.some(tool => tool.action != null) ? 'Open your round to record scores or shots.' : reply.line);
      setAskSample(reply.mode === 'sample');
    });
  };
  return <>
    <View style={styles.playRow}>
      <Pressable accessibilityRole="button" accessibilityLabel="Ask the caddie" accessibilityState={{ expanded: askOn }}
        onPress={() => { clear(); setAskOn(!askOn); }} style={[styles.secondary, styles.playHit]}>
        <Text style={styles.secondaryText}>Ask the caddie</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Bag" onPress={() => router.push('/bag')} style={[styles.secondary, styles.playHit]}>
        <Text style={styles.secondaryText}>Bag</Text>
      </Pressable>
    </View>
    {askOn ? <View style={styles.card}>
      <TextInput accessibilityLabel="Ask" value={askDraft} onChangeText={setAskDraft} onSubmitEditing={sendAsk}
        placeholder={selected ? `Ask about hole ${selected.hole}` : 'Ask about golf'}
        maxLength={500} placeholderTextColor={colors.muted} style={styles.input} />
      <Pressable accessibilityRole="button" accessibilityLabel="Send" onPress={sendAsk} style={styles.primary}>
        <Text style={styles.primaryText}>Send</Text>
      </Pressable>
      {askReply ? <Text accessibilityLiveRegion="polite" style={styles.meta}>{askReply}</Text> : null}
      {askSample ? <Text style={styles.meta}>{SAMPLE_ANSWER_LABEL}</Text> : null}
    </View> : null}
  </>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  wordmark: { fontSize: 36, color: colors.navy },
  hero: { height: 120 },
  resume: { backgroundColor: colors.navy, borderRadius: 24, overflow: 'hidden' },
  resumeBody: { padding: 18, gap: 4 },
  resumeLabel: { color: colors.white, fontFamily: font.family, fontSize: 13, fontWeight: '800', letterSpacing: 1 },
  light: { color: colors.white },
  stack: { gap: 8 },
  body: { padding: 16, gap: 10 },
  who: { flexShrink: 1, color: colors.navy, fontFamily: font.family, fontSize: type.body, fontWeight: '700' },
  card: { backgroundColor: colors.white, borderRadius: 24, padding: 16, gap: 8, borderWidth: 1, borderColor: colors.line },
  tool: { minHeight: 72, paddingHorizontal: 12, paddingVertical: 10, justifyContent: 'center', borderRadius: 16, backgroundColor: colors.navy, gap: 3 },
  toolTitle: { fontFamily: font.family, color: colors.white, fontSize: 18, fontWeight: '800' },
  toolDetail: { fontFamily: font.family, color: colors.white, fontSize: 14, fontWeight: '500' },
  kicker: { color: colors.muted, fontFamily: font.family, fontSize: 13, fontWeight: '800', letterSpacing: 0.8 },
  course: { color: colors.navy, fontSize: 42, lineHeight: 46 },
  meta: { color: colors.navy, fontFamily: font.family, fontSize: 17, lineHeight: 24 },
  tileDisclaimer: { color: colors.muted, fontFamily: font.family, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  playRow: { flexDirection: 'row', gap: 8 },
  playHit: { flex: 1 },
  primary: { minHeight: 56, padding: 8, borderRadius: 16, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  primaryText: { textAlign: 'center', color: colors.white, fontFamily: font.family, fontSize: type.body, fontWeight: '800' },
  secondary: { minHeight: 56, padding: 8, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { textAlign: 'center', color: colors.navy, fontFamily: font.family, fontSize: type.body, fontWeight: '800' },
  row: { minHeight: 56, justifyContent: 'center' },
  input: { minHeight: 56, borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 12, color: colors.navy, fontFamily: font.family, fontSize: 17 },
});
