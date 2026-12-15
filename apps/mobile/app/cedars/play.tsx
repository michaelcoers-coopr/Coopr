import {windLabel} from '../../src/station-weather';
import { useRoundPolicy } from '../../src/round-policy';
import { useHoleDecision, DecisionEvidence } from '../../src/caddie-decision-view';
import { nextRoundRevision } from '../../src/round-revision';
import { useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  type HighCedarsTee,
  type PlayLineId,
  highCedarsCourse,
  highCedarsStrokeIndex,
  caddieSummary,
  presentCaddie,
  buildPlayLines,
  playTitle,
  selectPlayLine,
  windOnHole,
} from '@coopr/course';
import { colors, font, type as typeScale } from '@coopr/tokens';
import { calendarDate } from '@coopr/games';
import { deviceSaveFailed, retryDeviceSave } from '../../src/device-store';
import { finishHighCedarsRound, useRoundSaveFailed } from '../../src/personal-round-save';
import { useCourseWeather } from '../../src/use-course-weather';
import { readHighCedarsOpen, saveHighCedarsOpen } from '../../src/cedars-round';
import { HolePicture } from '../../src/imagery/picture';
import { resolveHoleImagery } from '../../src/imagery/resolve';
import { ViewSelector } from '../../src/imagery/selector';
import { persistedView, viewChoice, type ImageryView } from '../../src/imagery/views';
import { useLocalStore } from '../../src/local-store';
import { planCedarsSync, shareHighCedarsRound, shouldArchiveRound } from '../../src/round-bridge';
import { AERIAL_MARKER_SKIPPED, aerialHoleCreditLine } from '../../src/aerial/project';
import { useTalkCaddie } from '../../src/talk-overlay';
import { markScore, revertScore, type ScoreMark } from '../../src/hole/model';
import { roundRecap, toParLabel } from '../../src/hole/recap';
import { HoleShell } from '../../src/hole/shell';

const EMPTY: Array<number | null> = Array.from({ length: 18 }, () => null);

/** High Cedars uses the same hole shell as Auburn. The picture is the mapped plan. There is no photo set. */
export default function CedarsPlay() {
  const insets = useSafeAreaInsets();
  const store = useLocalStore();
  const saved = useRef(shareHighCedarsRound(readHighCedarsOpen(), { hole: store.currentHole, strokes: store.holes, putts: store.putts, penalties: store.penalties, sharedRound: store.sharedRound })).current;
  const roundId = useRef(saved?.id ?? `high-cedars-${Date.now()}`);
  const finished = useRef(false);
  const finishing = useRef(false);
  const [savingFinish, setSavingFinish] = useState(false);
  const [finishFailed, setFinishFailed] = useState(false);
  const saveFailed = useRoundSaveFailed();
  const [holeNumber, setHoleNumber] = useState(saved?.hole ?? 1);
  const [tee, setTee] = useState<HighCedarsTee>(saved?.tee ?? 'white');
  const [teesOpen, setTeesOpen] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [strokes, setStrokes] = useState<Array<number | null>>(saved?.strokes ?? EMPTY);
  const [ready, setReady] = useState(saved != null);
  const [done, setDone] = useState(false);
  const [lineId, setLineId] = useState<PlayLineId | null>(null);
  const [revision, setRevision] = useState<ScoreMark | null>(null);
  const { sky, weatherLabel, onWeather } = useCourseWeather(highCedarsCourse);
  const [picked, setPicked] = useState<ImageryView | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const html = document.documentElement;
    const body = document.body;
    const previous = [html.style.overflow, body.style.overflow, body.style.height];
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    body.style.height = '100%';
    return () => {
      html.style.overflow = previous[0] ?? '';
      body.style.overflow = previous[1] ?? '';
      body.style.height = previous[2] ?? '';
    };
  }, []);

  useEffect(() => {
    const open = readHighCedarsOpen();
    const missingStats = saved?.id === open?.id && ((open?.putts == null && saved?.putts != null) || (open?.penalties == null && saved?.penalties != null));
    const missingPolicy = saved?.id === open?.id && saved?.advicePolicy != null && JSON.stringify(saved.advicePolicy) !== JSON.stringify(open?.advicePolicy);
    if (saved && (!open || (saved.revision ?? 0) > (open.revision ?? 0) || missingStats || missingPolicy)) saveHighCedarsOpen(saved);
    setReady(true);
  }, []);

  const holesRef = useRef(store.holes);
  const holeRef = useRef(store.currentHole);
  const setStrokesRef = useRef(store.setStrokes);
  const setHoleRef = useRef(store.setCurrentHole);
  const adoptRef = useRef(store.adoptPersonalRound);
  const sharedRef = useRef(store.sharedRound);
  adoptRef.current = store.adoptPersonalRound;
  sharedRef.current = store.sharedRound;
  holesRef.current = store.holes;
  holeRef.current = store.currentHole;
  setStrokesRef.current = store.setStrokes;
  setHoleRef.current = store.setCurrentHole;

  useEffect(() => {
    if (finishing.current) return;
    const plan = planCedarsSync({
      ready,
      done,
      holeNumber,
      tee,
      strokes,
      holes: holesRef.current,
      currentHole: holeRef.current,
      open: readHighCedarsOpen(),
    });
    if (plan.save) saveHighCedarsOpen({ ...plan.save, revision: nextRoundRevision(readHighCedarsOpen()?.revision, sharedRef.current?.revision) });
    const open = readHighCedarsOpen();
    if (open && (plan.save || plan.strokeIndexes.length > 0 || plan.setHole != null)) adoptRef.current(open);
  }, [ready, done, holeNumber, tee, strokes]);

  const talkHole = highCedarsCourse.holes[holeNumber - 1];
  const rules = useRoundPolicy('high-cedars', !done && !savingFinish);
  const checked = useHoleDecision({ courseId: 'high-cedars', roundId: roundId.current, hole: holeNumber, tee,
    cardYards: talkHole?.yards[tee] ?? null, policy: rules.policy });
  const talk = useTalkCaddie({
    decision: checked.decision, decisionKey: checked.key, policy: rules.policy,
    hole: holeNumber,
    par: talkHole?.par ?? null,
    atTee: true,
    gpsYards: null,
    headwindMph: sky.available && talkHole?.bearingDeg != null ? windOnHole({ windFromDeg: sky.windFromDeg, windMph: sky.windMph, bearingDeg: talkHole.bearingDeg }).headwindMph : null,
    elevationFeet: null,
    temperatureF: sky.available ? sky.temperatureF : null,
    windMph: sky.available ? sky.windMph : null,
    scoreStrokes: strokes[holeNumber - 1] ?? null,
    cardLine: talkHole ? `Hole ${talkHole.hole}, par ${talkHole.par}, ${talkHole.yards[tee]} card` : null,
    onScore: (target, next) => {
      if (finishing.current) return;
      setStrokes((current) => current.map((value, index) => (index === target - 1 ? next : value)));
    },
    onPutts: () => undefined,
    onSetClub: () => undefined,
    onMiss: () => undefined,
    onNext: () => { if (!finishing.current) setHoleNumber((value) => Math.min(18, value + 1)); },
  });

  const hole = highCedarsCourse.holes[holeNumber - 1];
  if (!hole) return null;
  const wind = sky.available && hole.bearingDeg != null
    ? windOnHole({ windFromDeg: sky.windFromDeg, windMph: sky.windMph, bearingDeg: hole.bearingDeg })
    : null;
  const playLines = buildPlayLines(hole, tee, { headwindMph: wind?.headwindMph ?? null, temperatureF: sky.available ? sky.temperatureF : null });
  const caddie = presentCaddie(playLines, { par: hole.par, lineYards: hole.lineMissing ? null : hole.lineYd, greenYards: hole.greenMissing ? null : hole.yards[tee] });
  const selectedLine = caddie.plays.find((item) => item.id === lineId) ?? null;
  const scored = strokes.filter((value) => value != null).length;
  const toPar = highCedarsCourse.holes.reduce((sum, item, index) => (strokes[index] == null ? sum : sum + (strokes[index] as number) - item.par), 0);

  const interactive = () => !finishing.current && !finished.current;
  const setHoleScore = (next: number | null) => {
    if (!interactive()) return;
    const previous = strokes[hole.hole - 1] ?? null;
    if (next === previous) return;
    setRevision(markScore(hole.hole, previous));
    setStrokes((current) => current.map((value, index) => (index === hole.hole - 1 ? next : value)));
  };
  const revert = () => {
    if (!interactive()) return;
    if (!revision) return;
    setStrokes((current) => revertScore(current, revision));
    setRevision(null);
  };
  const persistOpen = () => {
    const open = readHighCedarsOpen();
    if (!strokes.some((value) => value != null) && !open) return;
    saveHighCedarsOpen({ ...open, hole: holeNumber, tee, strokes, id: open?.id ?? roundId.current, revision: open?.revision });
  };
  const goHome = () => {
    if (!interactive()) return;
    persistOpen();
    if (deviceSaveFailed()) {
      setConfirmExit(false);
      return;
    }
    router.replace('/');
  };
  const finish = async () => {
    if (finished.current || finishing.current) return;
    finishing.current = true;
    setSavingFinish(true);
    const open = readHighCedarsOpen();
    const id = open?.id ?? roundId.current;
    const savedRound = await finishHighCedarsRound({ ...open, hole: holeNumber, tee, strokes, id }, shouldArchiveRound(strokes) ? {
        id,
        playedOn: calendarDate(new Date()),
        courseName: highCedarsCourse.name,
        holes: highCedarsCourse.holes.map((item, index) => ({
          number: item.hole,
          par: item.par,
          yards: item.yards[tee],
          strokeIndex: highCedarsStrokeIndex(item, tee),
          strokes: strokes[index] ?? null,
          putts: open?.putts?.[index] ?? null,
          penalties: open?.penalties?.[index] ?? null,
          fairway: null,
          gir: null,
        })),
      } : null, store.completePersonalRound);
    finishing.current = false;
    setSavingFinish(false);
    setFinishFailed(!savedRound);
    if (!savedRound) return;
    finished.current = true;
    setDone(true);
  };

  if (done) {
    const recap = roundRecap(highCedarsCourse.holes.map((item, index) => ({ number: item.hole, par: item.par, strokes: strokes[index] ?? null })));
    return (
      <View style={styles.root}>
        <Stack.Screen options={{ headerShown: false, headerBackVisible: false }} />
        <View style={[styles.summaryWrap, { paddingTop: Math.max(insets.top, 16), paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={styles.summary}>
            <ScrollView style={styles.recapScroll}>
            <Text style={styles.note}>HIGH CEDARS</Text>
            <Text style={styles.gross}>{recap.gross == null ? '—' : String(recap.gross)}</Text>
            <Text style={styles.note}>{recap.toPar == null ? 'No scores' : `${toParLabel(recap.toPar)} · ${recap.scored} ${recap.scored === 1 ? 'hole' : 'holes'}`}</Text>
            {recap.rows.map((row) => (
              <Text key={row.number} style={styles.note}>{`${row.number} · par ${row.par} · ${row.strokes == null ? '—' : row.strokes}`}</Text>
            ))}
            </ScrollView>
            <Pressable accessibilityRole="button" accessibilityLabel="Exit" onPress={() => router.replace('/')} style={styles.finish}>
              <Text style={styles.finishText}>Exit</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false, headerBackVisible: false }} />
      <HoleShell
        saveFailed={saveFailed || finishFailed}
        onRetrySave={() => { if (finishFailed) void finish(); else retryDeviceSave(); }}
        background={rules.mode === 'practice' ? <HolePicture course="high-cedars" hole={hole.hole} kind={persistedView(viewChoice('high-cedars', hole.hole), picked)} label={`Hole ${hole.hole} at High Cedars`} /> : <View style={{ flex: 1, backgroundColor: '#0B1F3A' }} />}
        overlay={top => <ViewSelector top={top} choice={viewChoice('high-cedars', hole.hole)} selected={persistedView(viewChoice('high-cedars', hole.hole), picked)} onSelect={(next) => { if (interactive()) setPicked(next); }} />}
        courseName="High Cedars"
        hole={hole.hole}
        par={hole.par}
        plannerCourse={rules.mode === 'practice' ? 'high-cedars' : undefined}
        teeName={tee}
        yardage={checked.decision.rawYards}
        yardageSource={checked.manual ? 'Manual' : 'Card'}
        playsLike={checked.decision.adjustedYards}
        pauseAdvance={teesOpen || confirmExit || talk.phase !== 'idle' || talk.isOpen}
        weatherSource={sky.available ? ('station' in sky ? 'NWS ' + sky.station : 'Apple Weather') : undefined}
        weatherLabel={sky.available && rules.mode === 'practice' ? weatherLabel+' · '+windLabel(sky) : weatherLabel}
        onWeather={onWeather}
        canEnterDistance={rules.mode === 'practice'}
        caddieLine={checked.decision.action}
        caddieReason={checked.decision.reason}
        onPolicy={rules.open}
        onSelectHole={(number) => { if (interactive()) setHoleNumber(number); }}
        strokes={strokes[hole.hole - 1] ?? null}
        onScore={setHoleScore}
        revision={revision}
        onRevert={revert}
        onHome={goHome}
        onAsk={() => { if (interactive()) talk.open(); }}
        onTools={() => { if (!interactive()) return; persistOpen(); if (!deviceSaveFailed()) router.push('/play'); }}
        onPrevious={() => { if (interactive()) setHoleNumber((value) => Math.max(1, value - 1)); }}
        onTee={() => { if (interactive()) setTeesOpen(true); }}
        onExit={() => { if (interactive()) setConfirmExit(true); }}
        onNext={hole.hole === 18 ? finish : () => { if (interactive()) setHoleNumber((value) => Math.min(18, value + 1)); }}
        nextLabel={hole.hole === 18 ? 'Finish' : 'Next hole'}
        credit={resolveHoleImagery('high-cedars', hole.hole, persistedView(viewChoice('high-cedars', hole.hole), picked) ?? 'tactical').attribution || aerialHoleCreditLine()}
        strategy={<View>{sky.available && rules.mode==='practice' ? <Text style={{color:'white',padding:8}}>{('station' in sky ? 'Nearby NWS station '+sky.station : 'Apple Weather')+' · '+weatherLabel+'F · '+windLabel(sky)+(sky.observedAt?' · '+new Date(sky.observedAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):'')}</Text> : null}{checked.editor}<DecisionEvidence decision={checked.decision} distance={checked.distance} /></View>}
        notes={<View><Text style={styles.note}>Geometry © OpenStreetMap contributors, ODbL. Yardages are the 2019 club card. Target geometry is not verified for hazard clearance.</Text>
          {rules.mode === 'practice' ? hole.unverified.map(note => <Text key={note} style={styles.note}>{note}</Text>) : null}
          <Text style={styles.note}>{AERIAL_MARKER_SKIPPED}</Text>
          <Text style={styles.noteSection}>SCORECARD</Text>
          {highCedarsCourse.holes.map((item, index) => <Text key={item.hole} style={styles.note}>{`${item.hole} · par ${item.par} · ${strokes[index] == null ? '—' : strokes[index]}`}</Text>)}
          <Text style={styles.note}>{`Tee · ${tee}`}</Text>
        </View>}
      />
      {savingFinish ? (
        <Modal transparent animationType="none" onRequestClose={() => undefined}>
        <View style={styles.sheetScrim} accessibilityViewIsModal>
          <View style={styles.sheet}><Text accessibilityRole="alert" style={styles.body}>Saving round…</Text></View>
        </View>
        </Modal>
      ) : null}
      {teesOpen ? (
        <Modal transparent animationType="none" onRequestClose={() => setTeesOpen(false)}>
        <View style={styles.sheetScrim}>
          <View style={styles.sheet}>
            {highCedarsCourse.tees.map((item) => (
              <Pressable key={item.key} accessibilityRole="button" accessibilityLabel={`${item.name} tees`} onPress={() => { if (!interactive()) return; setTee(item.key); setTeesOpen(false); }} style={styles.teeHit}>
                <Text style={styles.body}>{`${item.name}${rules.mode === 'devices_prohibited' ? '' : ` · ${item.totalYards.toLocaleString('en-US')}`}${item.womenRating ? ` · Women ${item.womenRating.course}/${item.womenRating.slope}` : ''}${item.menRating ? ` · Men ${item.menRating.course}/${item.menRating.slope}` : ''}`}</Text>
              </Pressable>
            ))}
            <Pressable accessibilityRole="button" accessibilityLabel="Close tees" onPress={() => setTeesOpen(false)} style={styles.primary}>
              <Text style={styles.primaryText}>Close</Text>
            </Pressable>
          </View>
        </View>
        </Modal>
      ) : null}
      {confirmExit ? (
        <Modal transparent animationType="none" onRequestClose={() => setConfirmExit(false)}>
        <View style={styles.sheetScrim}>
          <View style={styles.sheet}>
            <Text style={styles.body}>Scores stay on this phone.</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Leave round" onPress={goHome} style={styles.primary}>
              <Text style={styles.primaryText}>Leave round</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Keep playing" onPress={() => setConfirmExit(false)} style={styles.secondary}>
              <Text style={styles.secondaryText}>Keep playing</Text>
            </Pressable>
          </View>
        </View>
        </Modal>
      ) : null}
      {rules.dialog}
      {talk.overlay}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.navy, overflow: 'hidden' },
  ground: { flex: 1, backgroundColor: '#E7F0D8' },
  appleChip: { width: 112, height: 56, borderRadius: 14, backgroundColor: 'rgba(11,31,58,0.92)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  appleText: { color: colors.white, fontFamily: font.family, fontSize: 12, fontWeight: '800', textAlign: 'center' },
  plays: { flexDirection: 'row', gap: 6, marginTop: 6 },
  play: { flex: 1, minHeight: 56, borderRadius: 14, paddingHorizontal: 6, paddingVertical: 6, backgroundColor: 'rgba(255,255,255,0.14)', justifyContent: 'center' },
  playName: { color: colors.white, fontFamily: font.family, fontSize: 12, fontWeight: '800' },
  playYards: { color: colors.white, fontFamily: font.family, fontSize: 11, fontWeight: '700', marginTop: 2 },
  lineOn: { borderWidth: 2, borderColor: '#8AC926' },
  tip: { color: colors.navy, fontFamily: font.family, fontSize: 16, fontWeight: '700' },
  section: { color: colors.muted, fontFamily: font.family, fontSize: 11, fontWeight: '800', marginTop: 10 },
  note: { color: colors.white, fontFamily: font.family, fontSize: 15, lineHeight: 20, marginTop: 4 },
  noteSection: { color: 'rgba(255,255,255,0.72)', fontFamily: font.family, fontSize: 11, fontWeight: '800', marginTop: 10 },
  body: { color: colors.navy, fontFamily: font.family, fontSize: 15, lineHeight: 20, marginTop: 4 },
  primary: { minHeight: 56, borderRadius: 16, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  primaryText: { color: colors.white, fontFamily: font.family, fontSize: typeScale.body, fontWeight: '800' },
  finish: { minHeight: 56, borderRadius: 16, backgroundColor: '#8AC926', alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  finishText: { color: colors.navy, fontFamily: font.family, fontSize: typeScale.body, fontWeight: '800' },
  secondary: { minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: colors.navy, fontFamily: font.family, fontSize: typeScale.body, fontWeight: '800' },
  sheetScrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(4,10,24,0.55)', justifyContent: 'flex-end', zIndex: 60 },
  sheet: { backgroundColor: 'rgba(255,255,255,0.96)', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16 },
  teeHit: { minHeight: 56, justifyContent: 'center' },
  summaryWrap: { flex: 1, justifyContent: 'flex-end', padding: 16 },
  recapScroll: { flexShrink: 1 },
  summary: { flexShrink: 1, backgroundColor: 'rgba(11,31,58,0.94)', borderRadius: 24, padding: 16 },
  gross: { color: colors.white, fontSize: 64, lineHeight: 66 },
});
