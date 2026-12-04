import { useEffect, useRef, useState } from 'react';
import { Image, Linking, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Stack, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  type AuburnTee,
  type DrawerStop,
  applyScore,
  auburnCourse,
  distancesForTee,
  drawerStops,
  estimatedPlaysLike,
  hazardLine,
  lowerScore,
  moveDrawer,
  notesFor,
  snapDrawer,
  strokeIndexFor,
  windArrowDegrees,
  windOnHole,
} from '@coopr/course';
import { colors, font, signal, type as typeScale } from '@coopr/tokens';
import { archiveRound } from '../../src/analysis/archive';
import { readAuburnWeather, type CourseWeather } from '../../src/auburn-weather';
import { FittedCover, auburnRender } from '../../src/auburn-renders';
import { clearAuburnOpen, readAuburnOpen, saveAuburnOpen } from '../../src/auburn-round';
import { useDisplayFace } from '../../src/design/display-font';

const EMPTY: Array<number | null> = Array.from({ length: 18 }, () => null);

export default function AuburnPlay() {
  const display = useDisplayFace();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const saved = useRef(readAuburnOpen()).current;
  const [holeNumber, setHoleNumber] = useState(saved?.hole ?? 1);
  const [tee, setTee] = useState<AuburnTee>(saved?.tee ?? 'white');
  const [drawer, setDrawer] = useState<DrawerStop>('peek');
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const [teesOpen, setTeesOpen] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [strokes, setStrokes] = useState<Array<number | null>>(saved?.strokes ?? EMPTY);
  const [ready, setReady] = useState(saved != null);
  const [done, setDone] = useState(false);
  const [sky, setSky] = useState<CourseWeather>({ available: false, reason: 'Weather is unavailable.' });
  const dragStart = useRef(0);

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

  const hole = auburnCourse.holes[holeNumber - 1];
  const short = height < 700;
  const peekNeed = short ? 208 : 248;
  const stops = drawerStops(height, peekNeed);
  const shown = dragHeight ?? stops[drawer];

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        dragStart.current = shownRef.current;
      },
      onPanResponderMove: (_, gesture) => {
        const next = Math.min(stopsRef.current.full, Math.max(stopsRef.current.peek, dragStart.current - gesture.dy));
        setDragHeight(next);
      },
      onPanResponderRelease: (_, gesture) => {
        const projected = dragStart.current - gesture.dy - gesture.vy * 140;
        setDrawer(snapDrawer(projected, stopsRef.current));
        setDragHeight(null);
      },
      onPanResponderTerminate: () => setDragHeight(null),
    }),
  ).current;
  const shownRef = useRef(shown);
  const stopsRef = useRef(stops);
  shownRef.current = shown;
  stopsRef.current = stops;

  if (!hole) return null;
  const distances = distancesForTee(hole, tee);
  const teeSet = auburnCourse.tees.find((item) => item.key === tee);
  const wind = sky.available ? windOnHole({ windFromDeg: sky.windFromDeg, windMph: sky.windMph, bearingDeg: hole.bearingDeg }) : null;
  const arrow = sky.available ? windArrowDegrees({ windFromDeg: sky.windFromDeg, bearingDeg: hole.bearingDeg }) : 0;
  const plays = estimatedPlaysLike({
    rawYards: distances.center,
    headwindMph: wind?.headwindMph ?? null,
    elevationFeet: hole.elevationFt,
    temperatureF: sky.available ? sky.temperatureF : null,
  });
  const scored = strokes.filter((value) => value != null).length;
  const toPar = auburnCourse.holes.reduce((sum, item, index) => {
    const value = strokes[index];
    return value == null ? sum : sum + value - item.par;
  }, 0);

  const finish = () => {
    try {
      archiveRound({
        id: `auburn-${Date.now()}`,
        playedOn: new Date().toISOString().slice(0, 10),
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
      });
      clearAuburnOpen();
    } catch {
      // The summary still shows.
    }
    setDone(true);
  };

  const leave = () => {
    saveAuburnOpen({ hole: holeNumber, tee, strokes });
    router.replace('/courses');
  };

  if (done) {
    const gross = strokes.reduce<number>((sum, value) => sum + (value ?? 0), 0);
    return (
      <View style={styles.root}>
        <Stack.Screen options={{ headerShown: false }} />
        <FittedCover source={auburnRender(18)} label="Auburn, 18th hole" />
        <View style={[styles.summaryWrap, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={styles.summary}>
            <Text style={styles.kicker}>ROUND</Text>
            <Text style={[styles.summaryTitle, { fontFamily: display }]}>AUBURN</Text>
            <Text style={[styles.gross, { fontFamily: display }]}>{scored > 0 ? String(gross) : '—'}</Text>
            <Text style={styles.sub}>{`${toParLabel(toPar)} · ${scored} holes · ${teeSet?.name ?? 'White'} tees`}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Exit" onPress={() => router.replace('/courses')} style={styles.primary}>
              <Text style={styles.primaryText}>Exit</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <FittedCover source={auburnRender(hole.hole)} label={`Hole ${hole.hole} at Auburn`} />
      <View pointerEvents="none" style={[styles.chip, { top: insets.top + 8 }]} accessibilityLabel={`Hole ${hole.hole}, par ${hole.par}`}>
        <Text style={[styles.chipNum, { fontFamily: display }]}>{hole.hole}</Text>
        <Text style={styles.chipText}>{`PAR ${hole.par} · ${teeSet?.name ?? 'White'} · ${toParLabel(toPar)}`}</Text>
      </View>
      {sky.available ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Apple Weather"
          onPress={() => void Linking.openURL(sky.attribution.legalUrl)}
          style={[styles.appleChip, { top: insets.top + 8 }]}
        >
          {sky.attribution.logoDarkUrl ? (
            <Image source={{ uri: sky.attribution.logoDarkUrl }} resizeMode="contain" style={styles.appleMark} accessibilityIgnoresInvertColors />
          ) : (
            <Text style={styles.appleText}> Weather</Text>
          )}
        </Pressable>
      ) : null}

      <View style={[styles.drawer, { height: shown, bottom: Math.max(insets.bottom, 0) }]}>
        <View {...pan.panHandlers} accessibilityLabel="Drag notes">
        <View style={styles.handleHit}>
          <View style={styles.handle} />
        </View>
        <View style={styles.yardRow}>
          <Yard label="F" value={distances.front == null ? '—' : String(distances.front)} face={display} />
          <Yard label="C" value={String(distances.center)} face={display} />
          <Yard label="B" value={distances.back == null ? '—' : String(distances.back)} face={display} />
        </View>
        <View style={styles.skyRow}>
          {sky.available ? <Text style={[styles.arrow, { transform: [{ rotate: `${arrow}deg` }] }]}>▲</Text> : null}
          <Text style={styles.skyText} numberOfLines={2}>
            {sky.available
              ? `${Math.round(sky.temperatureF)}° · ${wind?.phrase ?? 'Wind unavailable'}${sky.windGustMph != null ? ` · gust ${sky.windGustMph}` : ''}`
              : 'Weather unavailable'}
            {plays.yards != null ? ` · PLAYS LIKE ${formatYards(plays.yards)} Estimated` : ` · Slope ${hole.slopeAdjustYd > 0 ? '+' : ''}${hole.slopeAdjustYd} yd Estimated`}
          </Text>
        </View>
        <Text style={styles.tip} numberOfLines={drawer === 'peek' ? 1 : 3}>{hole.tip}</Text>
        </View>
        {drawer !== 'peek' ? (
          <ScrollView style={styles.notes} contentContainerStyle={styles.notesBody}>
            <Text style={styles.section}>CADDIE</Text>
            <Text style={styles.body}>{hole.secret}</Text>
            <Text style={styles.section}>HAZARDS · ESTIMATED</Text>
            {hole.hazards.length === 0 ? <Text style={styles.body}>Nothing mapped close to the line.</Text> : null}
            {hole.hazards.slice(0, 6).map((hazard, index) => (
              <Text key={`${hazard.kind}-${index}`} style={styles.body}>{hazardLine(hazard, tee)}</Text>
            ))}
            {drawer === 'full' ? (
              <View>
                <Text style={styles.section}>GREEN</Text>
                {notesFor(hole, ['green', 'pins']).map((note) => (
                  <Text key={note.text} style={styles.body}>{note.text}</Text>
                ))}
                <Text style={styles.section}>SCORECARD</Text>
                {auburnCourse.holes.map((item, index) => (
                  <Pressable key={item.hole} accessibilityRole="button" accessibilityLabel={`Go to hole ${item.hole}`} onPress={() => setHoleNumber(item.hole)} style={styles.cardRow}>
                    <Text style={[styles.cardHole, { fontFamily: display }]}>{item.hole}</Text>
                    <Text style={styles.body}>{`Par ${item.par} · Hcp ${strokeIndexFor(item, tee)}`}</Text>
                    <Text style={[styles.cardScore, { fontFamily: display }]}>{strokes[index] == null ? '—' : String(strokes[index])}</Text>
                  </Pressable>
                ))}
                <Text style={styles.credit}>{auburnCourse.attribution.osm}</Text>
              </View>
            ) : null}
          </ScrollView>
        ) : null}
        {drawer !== 'peek' ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
            {auburnCourse.holes.map((item) => {
              const on = item.hole === hole.hole;
              return (
                <Pressable key={item.hole} accessibilityRole="button" accessibilityLabel={`Hole ${item.hole}`} accessibilityState={{ selected: on }} onPress={() => setHoleNumber(item.hole)} style={[styles.stripHit, on && styles.stripOn]}>
                  <Text style={[styles.stripNum, { fontFamily: display }]}>{item.hole}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
        {short && drawer === 'peek' ? (
          <View style={styles.actions}>
            <Hit label="Exit" text="Exit" onPress={() => setConfirmExit(true)} />
            <Hit label="Score" text={strokes[hole.hole - 1] == null ? 'Score' : String(strokes[hole.hole - 1])} accent face={display} onPress={() => setStrokes((current) => current.map((value, index) => (index === hole.hole - 1 ? applyScore(value, hole.par) : value)))} />
            {hole.hole === 18 ? <Hit label="Finish" text="Finish" onPress={finish} /> : <Hit label="Next hole" text="Next" onPress={() => setHoleNumber((value) => Math.min(18, value + 1))} />}
            <Hit label="More notes" text="Notes" onPress={() => setDrawer((value) => moveDrawer(value, 'expand'))} />
          </View>
        ) : (
          <>
            <View style={styles.actions}>
              <Hit label="Previous hole" text="Prev" disabled={hole.hole === 1} onPress={() => setHoleNumber((value) => Math.max(1, value - 1))} />
              <Hit label="Lower score" text="−" onPress={() => setStrokes((current) => current.map((value, index) => (index === hole.hole - 1 ? lowerScore(value, hole.par) : value)))} />
              <Hit label="Score" text={strokes[hole.hole - 1] == null ? 'Score' : String(strokes[hole.hole - 1])} accent face={display} onPress={() => setStrokes((current) => current.map((value, index) => (index === hole.hole - 1 ? applyScore(value, hole.par) : value)))} />
              {hole.hole === 18 ? <Hit label="Finish" text="Finish" onPress={finish} /> : <Hit label="Next hole" text="Next" onPress={() => setHoleNumber((value) => Math.min(18, value + 1))} />}
            </View>
            <View style={styles.actions}>
              <Hit label="Exit" text="Exit" onPress={() => setConfirmExit(true)} />
              <Hit label="Change tee" text="Tee" onPress={() => setTeesOpen(true)} />
              {drawer !== 'peek' ? <Hit label="Fewer notes" text="Less" onPress={() => setDrawer((value) => moveDrawer(value, 'collapse'))} /> : null}
              {drawer !== 'full' ? <Hit label="More notes" text="Notes" onPress={() => setDrawer((value) => moveDrawer(value, 'expand'))} /> : null}
            </View>
          </>
        )}
      </View>

      {teesOpen ? (
        <View style={styles.sheetScrim}>
          <View style={styles.sheet}>
            <Text style={styles.kicker}>TEES</Text>
            <Text style={[styles.sheetTitle, { fontFamily: display }]}>2022 CARD</Text>
            {auburnCourse.tees.map((item) => (
              <Pressable key={item.key} accessibilityRole="button" accessibilityLabel={`${item.name} tees`} accessibilityState={{ selected: item.key === tee }} onPress={() => { setTee(item.key); setTeesOpen(false); }} style={[styles.teeHit, item.key === tee && styles.teeOn]}>
                <Text style={styles.teeName}>{`${item.name} · ${item.role}`}</Text>
                <Text style={[styles.teeYards, { fontFamily: display }]}>{item.totalYards.toLocaleString('en-US')}</Text>
              </Pressable>
            ))}
            <Pressable accessibilityRole="button" accessibilityLabel="Close tees" onPress={() => setTeesOpen(false)} style={styles.primary}>
              <Text style={styles.primaryText}>Close</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {confirmExit ? (
        <View style={styles.sheetScrim}>
          <View style={styles.sheet}>
            <Text style={styles.kicker}>LEAVE</Text>
            <Text style={styles.body}>Scores stay on this phone. You can resume this round.</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Leave round" onPress={leave} style={styles.primary}>
              <Text style={styles.primaryText}>Leave round</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Keep playing" onPress={() => setConfirmExit(false)} style={styles.secondary}>
              <Text style={styles.secondaryText}>Keep playing</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function toParLabel(toPar: number): string {
  if (toPar === 0) return 'E';
  return toPar > 0 ? `+${toPar}` : String(toPar);
}

function formatYards(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function Yard({ label, value, face }: { label: string; value: string; face: string }) {
  return (
    <View style={styles.yard}>
      <Text style={styles.yardLabel}>{label}</Text>
      <Text style={[styles.yardValue, { fontFamily: face }]}>{value}</Text>
    </View>
  );
}

function Hit({ label, text, onPress, disabled, accent, face }: { label: string; text: string; onPress: () => void; disabled?: boolean; accent?: boolean; face?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: disabled === true }} disabled={disabled} onPress={onPress} style={[styles.hit, accent && styles.hitAccent, disabled && styles.hitOff]}>
      <Text style={[styles.hitText, accent && styles.hitTextAccent, face ? { fontFamily: face, fontSize: 22 } : null]} numberOfLines={1}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.navy, overflow: 'hidden' },
  chip: {
    position: 'absolute',
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(247,245,242,0.88)',
    borderRadius: 14,
    paddingRight: 12,
    paddingLeft: 8,
    minHeight: 40,
  },
  chipNum: { color: colors.navy, fontSize: 28, lineHeight: 30 },
  chipText: { color: colors.navy, fontFamily: font.family, fontSize: 12, fontWeight: '800' },
  drawer: {
    position: 'absolute',
    left: 8,
    right: 8,
    backgroundColor: 'rgba(247,245,242,0.94)',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
  },
  handleHit: { minHeight: 28, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 44, height: 5, borderRadius: 3, backgroundColor: 'rgba(11,31,58,0.28)' },
  appleChip: {
    position: 'absolute',
    right: 10,
    minWidth: 56,
    minHeight: 56,
    maxWidth: 112,
    paddingHorizontal: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(247,245,242,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  appleMark: { width: 88, height: 28 },
  appleText: { color: colors.navy, fontFamily: font.family, fontSize: 12, fontWeight: '800', textAlign: 'center' },
  yardRow: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 8 },
  yard: { alignItems: 'center', minWidth: 64 },
  yardLabel: { color: colors.muted, fontFamily: font.family, fontSize: 10, fontWeight: '800' },
  yardValue: { color: colors.navy, fontSize: 28, lineHeight: 30 },
  skyRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, marginTop: 2 },
  arrow: { color: colors.navy, fontSize: 16, fontWeight: '800' },
  skyText: { flex: 1, color: colors.navy, fontFamily: font.family, fontSize: 12, fontWeight: '700' },
  tip: { color: colors.navy, fontFamily: font.family, fontSize: 14, lineHeight: 18, fontWeight: '700', paddingHorizontal: 12, paddingBottom: 4 },
  notes: { flex: 1 },
  notesBody: { paddingHorizontal: 12, paddingBottom: 8 },
  section: { color: colors.muted, fontFamily: font.family, fontSize: 11, fontWeight: '800', letterSpacing: 0.6, marginTop: 8 },
  body: { color: colors.text, fontFamily: font.family, fontSize: 14, lineHeight: 19, marginTop: 4 },
  cardRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardHole: { color: colors.navy, fontSize: 22, width: 32 },
  cardScore: { color: colors.navy, fontSize: 22, width: 36, textAlign: 'right' },
  credit: { color: colors.muted, fontFamily: font.family, fontSize: 11, marginTop: 8 },
  strip: { paddingHorizontal: 8, gap: 6 },
  stripHit: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  stripOn: { backgroundColor: signal.go },
  stripNum: { color: colors.navy, fontSize: 18 },
  actions: { flexDirection: 'row', gap: 6, paddingHorizontal: 8, paddingBottom: 6 },
  hit: { flex: 1, minHeight: 56, minWidth: 56, borderRadius: 14, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  hitAccent: { backgroundColor: signal.go },
  hitOff: { opacity: 0.35 },
  hitText: { color: colors.white, fontFamily: font.family, fontSize: 13, fontWeight: '800' },
  hitTextAccent: { color: colors.navy },
  sheetScrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(11,31,58,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: 'rgba(247,245,242,0.98)', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16 },
  sheetTitle: { color: colors.navy, fontSize: 40, lineHeight: 42, marginBottom: 8 },
  kicker: { color: colors.navy, fontFamily: font.family, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  teeHit: { minHeight: 64, borderRadius: 16, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, marginBottom: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  teeOn: { borderColor: colors.navy, backgroundColor: '#E7F6C8' },
  teeName: { color: colors.navy, fontFamily: font.family, fontSize: typeScale.body, fontWeight: '800' },
  teeYards: { color: colors.navy, fontSize: 28 },
  primary: { minHeight: 56, borderRadius: 16, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  primaryText: { color: colors.white, fontFamily: font.family, fontSize: typeScale.body, fontWeight: '800' },
  secondary: { minHeight: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  secondaryText: { color: colors.navy, fontFamily: font.family, fontSize: typeScale.body, fontWeight: '800' },
  summaryWrap: { flex: 1, justifyContent: 'flex-end', padding: 16 },
  summary: { backgroundColor: 'rgba(247,245,242,0.94)', borderRadius: 24, padding: 16 },
  summaryTitle: { color: colors.navy, fontSize: 56, lineHeight: 56 },
  gross: { color: colors.navy, fontSize: 72, lineHeight: 74 },
  sub: { color: colors.muted, fontFamily: font.family, fontSize: typeScale.body, marginBottom: 12 },
});
