import { useEffect, useRef, useState } from 'react';
import { Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  type AuburnTee,
  type PlayLineId,
  auburnCourse,
  buildPlayLines,
  clubCall,
  distancesForTee,
  estimatedPlaysLike,
  hazardLine,
  hazardsForTee,
  notesFor,
  playTitle,
  caddieSummary,
  presentCaddie,
  selectPlayLine,
  strokeIndexFor,
  windArrowDegrees,
  windOnHole,
} from '@coopr/course';
import { colors, font, type as typeScale } from '@coopr/tokens';
import { calendarDate } from '@coopr/games';
import { deviceSaveFailed, retryDeviceSave } from '../../src/device-store';
import { finishPersonalRound, useRoundSaveFailed } from '../../src/personal-round-save';
import { readAuburnWeather, type CourseWeather } from '../../src/auburn-weather';
import { HolePicture } from '../../src/imagery/picture';
import { resolveHoleImagery } from '../../src/imagery/resolve';
import { ViewSelector } from '../../src/imagery/selector';
import { persistedView, viewChoice, type ImageryView } from '../../src/imagery/views';
import { FittedCover, auburnRender } from '../../src/auburn-renders';
import { readAuburnOpen, saveAuburnOpen } from '../../src/auburn-round';
import { markScore, revertScore, type ScoreMark } from '../../src/hole/model';
import { roundRecap, toParLabel } from '../../src/hole/recap';
import { HoleShell } from '../../src/hole/shell';
import { shouldArchiveRound } from '../../src/round-bridge';
import { useTalkCaddie } from '../../src/talk-overlay';
import { useDisplayFace } from '../../src/design/display-font';

const EMPTY: Array<number | null> = Array.from({ length: 18 }, () => null);

/** Auburn feeds the shared hole shell. The card, weather, and score store stay as they are. */
export default function AuburnPlay() {
  const display = useDisplayFace();
  const insets = useSafeAreaInsets();
  const saved = useRef(readAuburnOpen()).current;
  const roundId = useRef(`auburn-${Date.now()}`);
  const finished = useRef(false);
  const saveFailed = useRoundSaveFailed();
  const [holeNumber, setHoleNumber] = useState(saved?.hole ?? 1);
  const [tee, setTee] = useState<AuburnTee>(saved?.tee ?? 'white');
  const [teesOpen, setTeesOpen] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [strokes, setStrokes] = useState<Array<number | null>>(saved?.strokes ?? EMPTY);
  const [revision, setRevision] = useState<ScoreMark | null>(null);
  const [ready, setReady] = useState(saved != null);
  const [done, setDone] = useState(false);
  const [lineId, setLineId] = useState<PlayLineId | null>(null);
  const [sky, setSky] = useState<CourseWeather>({ available: false, reason: 'Weather is unavailable.' });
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
    setReady(true);
    let cancelled = false;
    void readAuburnWeather().then((next) => {
      if (!cancelled) setSky(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready || done) return;
    saveAuburnOpen({ hole: holeNumber, tee, strokes });
  }, [ready, done, holeNumber, tee, strokes]);

  const talkHole = auburnCourse.holes[holeNumber - 1];
  const talk = useTalkCaddie({
    hole: holeNumber,
    par: talkHole?.par ?? null,
    atTee: true,
    gpsYards: null,
    headwindMph: sky.available && talkHole ? windOnHole({ windFromDeg: sky.windFromDeg, windMph: sky.windMph, bearingDeg: talkHole.bearingDeg }).headwindMph : null,
    elevationFeet: talkHole?.elevationFt ?? null,
    temperatureF: sky.available ? sky.temperatureF : null,
    windMph: sky.available ? sky.windMph : null,
    profiles: [],
    scoreStrokes: strokes[holeNumber - 1] ?? null,
    cardLine: talkHole ? `Hole ${talkHole.hole}, par ${talkHole.par}` : null,
    onScore: (target, next) => {
      setStrokes((current) => current.map((value, index) => (index === target - 1 ? next : value)));
    },
    onPutts: () => undefined,
    onSetClub: () => undefined,
    onMiss: () => undefined,
    onNext: () => setHoleNumber((value) => Math.min(18, value + 1)),
  });

  const hole = auburnCourse.holes[holeNumber - 1];
  if (!hole) return null;
  const distances = distancesForTee(hole, tee);
  const wind = sky.available ? windOnHole({ windFromDeg: sky.windFromDeg, windMph: sky.windMph, bearingDeg: hole.bearingDeg }) : null;
  const arrow = sky.available ? windArrowDegrees({ windFromDeg: sky.windFromDeg, bearingDeg: hole.bearingDeg }) : 0;
  const plays = estimatedPlaysLike({
    rawYards: distances.center,
    headwindMph: wind?.headwindMph ?? null,
    elevationFeet: hole.elevationFt,
    temperatureF: sky.available ? sky.temperatureF : null,
  });
  const playLines = buildPlayLines(hole, tee, {
    headwindMph: wind?.headwindMph ?? null,
    temperatureF: sky.available ? sky.temperatureF : null,
  });
  const caddie = presentCaddie(playLines, { par: hole.par, lineYards: hole.lineYd, greenYards: distances.center });
  const selectedLine = caddie.plays.find((item) => item.id === lineId) ?? null;
  const calledClub = clubCall(distances.center, hazardsForTee(hole, tee));
  const scored = strokes.filter((value) => value != null).length;
  const toPar = auburnCourse.holes.reduce((sum, item, index) => (strokes[index] == null ? sum : sum + (strokes[index] as number) - item.par), 0);

  const setHoleScore = (next: number | null) => {
    const previous = strokes[hole.hole - 1] ?? null;
    if (next === previous) return;
    setRevision(markScore(hole.hole, previous));
    setStrokes((current) => current.map((value, index) => (index === hole.hole - 1 ? next : value)));
  };

  const revert = () => {
    if (!revision) return;
    setStrokes((current) => revertScore(current, revision));
    setRevision(null);
  };

  const goHome = () => {
    saveAuburnOpen({ hole: holeNumber, tee, strokes });
    if (deviceSaveFailed()) {
      setConfirmExit(false);
      return;
    }
    router.replace('/');
  };

  const finish = () => {
    if (finished.current) return;
    const savedRound = finishPersonalRound('auburn', shouldArchiveRound(strokes) ? {
        id: roundId.current,
        playedOn: calendarDate(new Date()),
        courseName: auburnCourse.name,
        holes: auburnCourse.holes.map((item, index) => ({
          number: item.hole,
          par: item.par,
          yards: item.yards[tee],
          strokeIndex: strokeIndexFor(item, tee),
          strokes: strokes[index] ?? null,
          putts: null,
          penalties: null,
          fairway: null,
          gir: null,
        })),
      } : null);
    if (!savedRound) return;
    finished.current = true;
    setDone(true);
  };

  if (done) {
    const recap = roundRecap(auburnCourse.holes.map((item, index) => ({ number: item.hole, par: item.par, strokes: strokes[index] ?? null })));
    return (
      <View style={styles.root}>
        <Stack.Screen options={{ headerShown: false, headerBackVisible: false }} />
        <FittedCover source={auburnRender(18)} label="Auburn, 18th hole" />
        <View style={[styles.summaryWrap, { paddingTop: Math.max(insets.top, 16), paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={styles.summary}>
            <ScrollView style={styles.recapScroll}>
            <Text style={[styles.summaryTitle, { fontFamily: display }]}>AUBURN</Text>
            <Text style={[styles.gross, { fontFamily: display }]}>{recap.gross == null ? '—' : String(recap.gross)}</Text>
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
        saveFailed={saveFailed}
        onRetrySave={() => { retryDeviceSave(); }}
        background={<HolePicture course="auburn" hole={hole.hole} kind={persistedView(viewChoice('auburn', hole.hole), picked)} label={`Hole ${hole.hole} at Auburn`} />}
        overlay={<ViewSelector choice={viewChoice('auburn', hole.hole)} selected={persistedView(viewChoice('auburn', hole.hole), picked)} onSelect={setPicked} />}
        courseName="Auburn"
        hole={hole.hole}
        par={hole.par}
        teeName={tee}
        yardage={distances.center}
        yardageSource="Card"
        playsLike={plays.yards}
        weatherLabel={sky.available ? `${Math.round(sky.temperatureF)}°` : 'Unavailable'}
        onWeather={sky.available ? () => void Linking.openURL(sky.attribution.legalUrl) : undefined}
        caddieLine={caddieSummary(caddie)}
        onSelectHole={(number) => setHoleNumber(number)}
        strokes={strokes[hole.hole - 1] ?? null}
        onScore={setHoleScore}
        revision={revision}
        onRevert={revert}
        onPrevious={() => setHoleNumber((value) => Math.max(1, value - 1))}
        onTee={() => setTeesOpen(true)}
        onHome={goHome}
        onAsk={() => talk.open()}
        onExit={() => setConfirmExit(true)}
        onNext={hole.hole === 18 ? finish : () => setHoleNumber((value) => Math.min(18, value + 1))}
        nextLabel={hole.hole === 18 ? 'Finish' : 'Next hole'}
        credit={resolveHoleImagery('auburn', hole.hole, persistedView(viewChoice('auburn', hole.hole), picked) ?? 'cinematic').attribution || 'Illustration: Auburn GC'}
        strategy={
          <View style={styles.plays}>
            {caddie.plays.map((item) => (
              <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={playTitle(item.id)} accessibilityState={{ selected: item.id === lineId }} onPress={() => setLineId(selectPlayLine(lineId, item.id, caddie.plays.map((line) => line.id)))} style={[styles.play, item.id === lineId && styles.lineOn]}>
                <Text style={styles.playName} numberOfLines={1}>{playTitle(item.id)}</Text>
                <Text style={styles.playYards} numberOfLines={1}>{`${item.carryYards} ${item.carryLabel}`}</Text>
              </Pressable>
            ))}
          </View>
        }
        notes={
          <View>
            {calledClub ? <Text style={styles.note}>{calledClub}</Text> : null}
            {caddie.notice ? <Text style={styles.note}>{caddie.notice}</Text> : null}
            {selectedLine ? (
              <Text style={styles.note} numberOfLines={2}>
                {`${selectedLine.reason}${selectedLine.hazard ? ` · ${selectedLine.hazard}` : ''}${selectedLine.playsLikeYards != null ? ` · Plays like ${selectedLine.playsLikeYards} Estimated` : ''}`}
              </Text>
            ) : null}
            <Text style={styles.note}>{hole.tip}</Text>
            <Text style={styles.noteSection}>CADDIE</Text>
            <Text style={styles.note}>{hole.secret}</Text>
            <Text style={styles.noteSection}>HAZARDS · ESTIMATED</Text>
            {hole.hazards.slice(0, 6).map((hazard, index) => (
              <Text key={`${hazard.kind}-${index}`} style={styles.note}>{hazardLine(hazard, tee)}</Text>
            ))}
            <Text style={styles.note}>
              {sky.available
                ? `${Math.round(sky.temperatureF)}° · ${wind?.phrase ?? ''}${sky.windGustMph != null ? ` · gust ${sky.windGustMph}` : ''}`
                : 'Weather unavailable'}
              {plays.yards != null ? ` · Plays like ${plays.yards} Estimated` : ` · Slope ${hole.slopeAdjustYd} yd Estimated`}
            </Text>
            <Text style={styles.noteSection}>GREEN</Text>
            {notesFor(hole, ['green', 'pins']).map((note) => (
              <Text key={note.text} style={styles.note}>{note.text}</Text>
            ))}
            <Text style={styles.note}>{`Tee · ${tee}`}</Text>
            <Text style={styles.note}>Green edges © OpenStreetMap contributors, ODbL. Elevation: USGS 3DEP bare earth, Estimated.</Text>
            {sky.available ? <Text style={{ transform: [{ rotate: `${arrow}deg` }], color: colors.white, fontSize: 16 }}>▲</Text> : null}
          </View>
        }
      />
      {teesOpen ? (
        <Modal transparent animationType="none" onRequestClose={() => setTeesOpen(false)}>
        <View style={styles.sheetScrim}>
          <View style={styles.sheet}>
            {auburnCourse.tees.map((item) => (
              <Pressable key={item.key} accessibilityRole="button" accessibilityLabel={`${item.name} tees`} onPress={() => { setTee(item.key); setTeesOpen(false); }} style={styles.teeHit}>
                <Text style={styles.body}>{`${item.name} · ${item.totalYards.toLocaleString('en-US')}`}</Text>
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
      {talk.overlay}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.navy, overflow: 'hidden' },
  appleChip: { width: 112, height: 56, borderRadius: 14, backgroundColor: 'rgba(11,31,58,0.92)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  appleMark: { width: 88, height: 28 },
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
  summaryTitle: { color: colors.white, fontSize: 56, lineHeight: 56 },
  gross: { color: colors.white, fontSize: 64, lineHeight: 66 },
  sub: { color: colors.white, fontFamily: font.family, fontSize: 16, marginBottom: 8 },
});
