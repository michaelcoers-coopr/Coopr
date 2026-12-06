import { useCallback, useEffect, useRef, useState } from 'react';
import { useActiveAdvicePolicy } from '../src/round-policy';
import { useDecision } from '../src/caddie-decision-view';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { router, Stack, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { buildTalkContext } from '@coopr/engine';
import { auburnCourse, windOnHole } from '@coopr/course';
import { colors, font, type } from '@coopr/tokens';
import { requestTalk, SAMPLE_ANSWER_LABEL } from '../src/talk-client';
import { readArchive } from '../src/analysis/archive';
import { formatToPar, homeRoundSummary } from '../src/analysis/home-rounds';
import type { StoredRound } from '../src/analysis/from-round';
import { subscribeDevice } from '../src/device-store';
import { coursePill } from '../src/design/home-copy';
import { useDisplayFace } from '../src/design/display-font';
import { useLocalStore } from '../src/local-store';
import { readCourseWeather, type CourseWeather } from '../src/auburn-weather';
import { readHighCedarsOpen } from '../src/cedars-round';
import { FittedCover, auburnRender } from '../src/auburn-renders';
import { readAuburnOpen } from '../src/auburn-round';
import { COURSE_CARDS } from '../src/courses/generated/scorecards';
import { listCourseOpens } from '../src/course-round';
import { courseIsPlayable } from '../src/imagery/access';

function toPar(strokes: readonly (number | null)[]): number | null {
  let sum = 0;
  let any = false;
  auburnCourse.holes.forEach((hole, index) => {
    const value = strokes[index];
    if (value == null) return;
    any = true;
    sum += value - hole.par;
  });
  return any ? sum : null;
}

/** Course first. A round in progress resumes. Otherwise the course picker starts one. */
export default function HomeScreen() {
  const { displayName, onboarded } = useLocalStore();
  const display = useDisplayFace();
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const openRound = readAuburnOpen();
  const cedarsRound = readHighCedarsOpen();
  const who = displayName.trim();
  const [archive, setArchive] = useState<StoredRound[]>([]);
  const summary = homeRoundSummary(archive);
  const grossShown = summary.kept >= 3 && summary.lastKept?.gross != null ? String(summary.lastKept.gross) : '—';
  const auburnEntered = openRound?.strokes.filter((value) => value != null).length ?? 0;
  const started = auburnEntered > 0;
  const resumeHole = openRound?.hole ?? 1;
  const auburnHole = auburnCourse.holes[resumeHole - 1];
  const holeWord = started || resumeHole > 1 ? 'NEXT HOLE' : 'FIRST HOLE';
  const pillLine = coursePill({ course: 'Auburn', hole: resumeHole, par: auburnHole?.par ?? 4 });
  const versus = openRound ? toPar(openRound.strokes) : null;
  const [sky, setSky] = useState<CourseWeather>({ available: false, reason: 'Weather is unavailable.' });
  const [askOn, setAskOn] = useState(false);
  const [askDraft, setAskDraft] = useState('');
  const [askReply, setAskReply] = useState<string | null>(null);
  const [askSample, setAskSample] = useState(false);
  const wind = sky.available && auburnHole
    ? windOnHole({ windFromDeg: sky.windFromDeg, windMph: sky.windMph, bearingDeg: auburnHole.bearingDeg })
    : null;
  const weather = sky.available ? `Apple Weather · ${Math.round(sky.temperatureF)}° · ${Math.round(sky.windMph)} mph` : 'Waiting on the sky';

  useEffect(() => {
    if (!onboarded) router.replace('/onboard');
  }, [onboarded]);

  useEffect(() => {
    const pull = () => setArchive(readArchive());
    pull();
    return subscribeDevice(pull);
  }, []);

  useEffect(() => {
    let cancel = false;
    void readCourseWeather(auburnCourse.latitude, auburnCourse.longitude).then((next) => {
      if (!cancel) setSky(next);
    });
    return () => {
      cancel = true;
    };
  }, []);

  const policy = useActiveAdvicePolicy();
  const checked = useDecision({ scope: { roundId: 'home', courseId: 'unknown', hole: 0, tee: '', targetId: 'unknown', profileRevision: '' }, policy, metric: 'carry', distanceInput: null });
  const askScope = JSON.stringify([checked.key, openRound, cedarsRound, listCourseOpens()]);
  const askKey = useRef(askScope); askKey.current = askScope;
  const requestNumber = useRef(0);
  useEffect(() => { requestNumber.current++; setAskReply(null); setAskDraft(''); }, [askScope, askOn]);
  useFocusEffect(useCallback(() => () => { requestNumber.current++; setAskReply(null); setAskOn(false); }, []));
  const sendAsk = () => {
    const text = askDraft.trim();
    if (!text) return;
    setAskDraft('');
    const key = askKey.current;
    const sequence = ++requestNumber.current;
    const holeNo = resumeHole;
    const par = auburnHole?.par ?? null;
    const context = buildTalkContext({
      policy, decision: checked.decision,
      hole: holeNo,
      par,
      atTee: !started,
      gpsYards: null,
      headwindMph: wind?.headwindMph ?? null,
      elevationFeet: auburnHole?.elevationFt ?? null,
      temperatureF: sky.available ? sky.temperatureF : null,
      windMph: sky.available ? sky.windMph : null,
      profiles: [],
      cardLine: par == null ? `Hole ${holeNo}` : `Hole ${holeNo}, par ${par}`,
    });
    void requestTalk(text, context).then((reply) => {
      if (askKey.current !== key || requestNumber.current !== sequence) return;
      setAskReply(reply.tools.some(tool => tool.action != null) ? 'Open your round to record scores or shots.' : reply.line);
      setAskSample(reply.mode === 'sample');
    });
  };

  const rows = [...summary.rows].reverse().slice(0, 3);

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}>
        <View style={[styles.hero, screenHeight < 700 || cedarsRound || openRound ? styles.heroShort : null]}>
          {policy.mode === 'practice' ? <FittedCover source={auburnRender(openRound?.hole ?? 1)} label="Auburn Golf Course" /> : null}
        </View>
        <View style={styles.body}>
          {who ? <Text style={styles.who}>{who}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Full tools: GPS, voice, shot marks" onPress={() => router.push('/play')} style={styles.secondary}>
            <Text style={styles.secondaryText}>Full tools: GPS, voice, shot marks</Text>
          </Pressable>
          {cedarsRound ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Resume High Cedars" onPress={() => router.push('/cedars/play')} style={styles.card}>
              <Text style={styles.kicker}>RESUME ROUND</Text>
              <Text style={[styles.course, { fontFamily: display }]}>High Cedars</Text>
              <Text style={styles.meta}>{`Hole ${cedarsRound.hole}`}</Text>
            </Pressable>
          ) : null}
          {listCourseOpens().filter((item) => courseIsPlayable(COURSE_CARDS.find((card) => card.id === item.id) ?? null)).map((item) => (
            <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Resume ${COURSE_CARDS.find((card) => card.id === item.id)?.name ?? item.id}`} onPress={() => router.push(`/c/${item.id}/play`)} style={styles.card}>
              <Text style={styles.kicker}>RESUME ROUND</Text>
              <Text style={[styles.course, { fontFamily: display }]}>{(COURSE_CARDS.find((card) => card.id === item.id)?.name ?? item.id).toUpperCase()}</Text>
              <Text style={styles.meta}>{`Hole ${item.hole}`}</Text>
            </Pressable>
          ))}
          {openRound ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Resume round. ${pillLine}. ${holeWord}`}
              onPress={() => router.push('/auburn/play')}
              style={styles.card}
            >
              <Text style={styles.kicker}>RESUME ROUND</Text>
              <Text style={[styles.course, { fontFamily: display }]}>Auburn</Text>
              <Text style={styles.meta}>{`Hole ${openRound.hole}`}</Text>
              {versus != null ? <Text style={styles.meta}>{formatToPar(versus)}</Text> : null}
            </Pressable>
          ) : null}
          <View style={styles.card}>
            <Text style={styles.kicker}>START ROUND</Text>
            <Text style={styles.meta}>{holeWord}</Text>
            <View style={styles.playRow}>
              <Pressable accessibilityRole="button" accessibilityLabel="Play Auburn" onPress={() => router.push('/auburn')} style={[styles.primary, styles.playHit]}>
                <Text style={styles.primaryText}>Auburn</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Play High Cedars" onPress={() => router.push('/cedars')} style={[styles.primary, styles.playHit]}>
                <Text style={styles.primaryText}>High Cedars</Text>
              </Pressable>
            </View>
          </View>
          <Text style={styles.meta}>{weather}</Text>
          <Text style={styles.kicker}>ROUNDS</Text>
          {rows.length === 0 ? <Text style={styles.meta}>No rounds yet. Your first one lands here.</Text> : null}
          {rows.map((row) => (
            <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={row.courseName} onPress={() => router.push('/rounds')} style={styles.row}>
              <Text style={styles.meta}>{`${row.playedOn} · ${row.courseName}${row.toPar == null ? '' : ` · ${formatToPar(row.toPar)}`}`}</Text>
            </Pressable>
          ))}
          {summary.kept >= 3 && summary.lastKept?.gross != null ? (
            <View style={styles.card}>
              <Text style={styles.kicker}>LAST 3 TO PAR</Text>
              <Text style={styles.course}>{summary.trend ?? '—'}</Text>
              <Text style={styles.meta}>{grossShown}</Text>
              {summary.disclaimer ? <Text style={styles.tileDisclaimer}>{summary.disclaimer}</Text> : null}
            </View>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Ask the caddie" onPress={() => setAskOn((value) => !value)} style={styles.secondary}>
            <Text style={styles.secondaryText}>Ask</Text>
          </Pressable>
          {askOn ? (
            <View style={styles.card}>
              <TextInput
                accessibilityLabel="Ask"
                value={askDraft}
                onChangeText={setAskDraft}
                onSubmitEditing={sendAsk}
                placeholder="Ask about this hole"
                placeholderTextColor={colors.muted}
                style={styles.input}
              />
              <Pressable accessibilityRole="button" accessibilityLabel="Send" onPress={sendAsk} style={styles.primary}>
                <Text style={styles.primaryText}>Send</Text>
              </Pressable>
              {askReply ? <Text style={styles.meta}>{askReply}</Text> : null}
              {askSample ? <Text style={styles.meta}>{SAMPLE_ANSWER_LABEL}</Text> : null}
            </View>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Foursome games" onPress={() => router.push('/games')} style={styles.secondary}>
            <Text style={styles.secondaryText}>Foursome games</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Courses" onPress={() => router.push('/courses')} style={styles.secondary}>
            <Text style={styles.secondaryText}>Courses</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Bag" onPress={() => router.push('/bag')} style={styles.secondary}>
            <Text style={styles.secondaryText}>Bag</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Analysis" onPress={() => router.push('/analysis')} style={styles.secondary}>
            <Text style={styles.secondaryText}>Analysis</Text>
          </Pressable>
        </View>
      </ScrollView>
      <View style={[styles.tabs, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Play" style={styles.tab}>
          <Text style={styles.tabOn}>Play</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Rounds" onPress={() => router.push('/rounds')} style={styles.tab}>
          <Text style={styles.tabText}>Rounds</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="More" onPress={() => router.push('/more')} style={styles.tab}>
          <Text style={styles.tabText}>More</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  hero: { height: 220, backgroundColor: colors.navy },
  heroShort: { height: 112 },
  body: { padding: 16, gap: 10 },
  who: { color: colors.navy, fontFamily: font.family, fontSize: type.body, fontWeight: '700' },
  card: { backgroundColor: colors.white, borderRadius: 24, padding: 16, gap: 8, borderWidth: 1, borderColor: colors.line },
  kicker: { color: colors.muted, fontFamily: font.family, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 },
  course: { color: colors.navy, fontSize: 42, lineHeight: 46 },
  meta: { color: colors.navy, fontFamily: font.family, fontSize: 17, lineHeight: 24 },
  soon: { color: colors.muted, fontFamily: font.family, fontSize: 15, lineHeight: 20 },
  tileDisclaimer: { color: colors.muted, fontFamily: font.family, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  playRow: { flexDirection: 'row', gap: 8 },
  playHit: { flex: 1 },
  primary: { minHeight: 56, borderRadius: 16, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: colors.white, fontFamily: font.family, fontSize: type.body, fontWeight: '800' },
  secondary: { minHeight: 56, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: colors.navy, fontFamily: font.family, fontSize: type.body, fontWeight: '800' },
  row: { minHeight: 56, justifyContent: 'center' },
  input: { minHeight: 56, borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 12, color: colors.navy, fontFamily: font.family, fontSize: 17 },
  tabs: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.line },
  tab: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  tabText: { color: colors.muted, fontFamily: font.family, fontSize: 15, fontWeight: '800' },
  tabOn: { color: colors.navy, fontFamily: font.family, fontSize: 15, fontWeight: '800' },
});
