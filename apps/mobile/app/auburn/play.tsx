import { useEffect, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Stack, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  type AuburnTee,
  applyScore,
  auburnCourse,
  distancesForTee,
  estimatedPlaysLike,
  hazardLine,
  lowerScore,
  moveDrawer,
  notesFor,
  type DrawerStop,
  windOnHole,
} from '@coopr/course';
import { colors, font, signal, type as typeScale } from '@coopr/tokens';
import { archiveRound } from '../../src/analysis/archive';
import { readAuburnWeather, type CourseWeather } from '../../src/auburn-weather';
import { auburnRender } from '../../src/auburn-renders';
import { useDisplayFace } from '../../src/design/display-font';
import { WEATHERKIT_LEGAL_URL } from '../../src/weatherkit';

const EMPTY: Array<number | null> = Array.from({ length: 18 }, () => null);

export default function AuburnPlay() {
  const display = useDisplayFace();
  const { height } = useWindowDimensions();
  const [holeNumber, setHoleNumber] = useState(1);
  const [tee, setTee] = useState<AuburnTee>('white');
  const [drawer, setDrawer] = useState<DrawerStop>('peek');
  const [teesOpen, setTeesOpen] = useState(false);
  const [strokes, setStrokes] = useState<Array<number | null>>(EMPTY);
  const [done, setDone] = useState(false);
  const [sky, setSky] = useState<CourseWeather>({ available: false, reason: 'Weather is unavailable.' });

  useEffect(() => {
    let cancelled = false;
    void readAuburnWeather().then((next) => {
      if (!cancelled) setSky(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const hole = auburnCourse.holes[holeNumber - 1];
  if (!hole) return null;
  const distances = distancesForTee(hole, tee);
  const teeSet = auburnCourse.tees.find((item) => item.key === tee);
  const wind = sky.available ? windOnHole({ windFromDeg: sky.windFromDeg, windMph: sky.windMph, bearingDeg: hole.bearingDeg }) : null;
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
  const maxDrawer = Math.max(280, height - 150);
  const drawerHeight = drawer === 'peek' ? Math.min(292, maxDrawer) : drawer === 'half' ? Math.round(maxDrawer * 0.78) : maxDrawer;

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
          strokeIndex: item.strokeIndex,
          strokes: strokes[index] ?? null,
          putts: null,
          penalties: null,
          fairway: null,
          gir: null,
        })),
      });
    } catch {
      // The summary still shows. A failed archive does not block the walk off the 18th.
    }
    setDone(true);
  };

  if (done) {
    const gross = strokes.reduce<number>((sum, value) => sum + (value ?? 0), 0);
    return (
      <View style={styles.root}>
        <Stack.Screen options={{ headerShown: false }} />
        <Image source={auburnRender(18)} style={StyleSheet.absoluteFill} resizeMode="cover" />
        <SafeAreaView style={styles.summaryWrap} edges={['top', 'bottom']}>
          <View style={styles.summary}>
            <Text style={styles.kicker}>ROUND</Text>
            <Text style={[styles.summaryTitle, { fontFamily: display }]}>AUBURN</Text>
            <Text style={[styles.gross, { fontFamily: display }]}>{scored > 0 ? String(gross) : '—'}</Text>
            <Text style={styles.sub}>{`${toParLabel(toPar)} · ${scored} holes · ${teeSet?.name ?? 'White'} tees`}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Exit" onPress={() => router.replace('/courses')} style={styles.primary}>
              <Text style={styles.primaryText}>Exit</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <Image source={auburnRender(hole.hole)} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel={`Hole ${hole.hole} at Auburn`} />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.hud} accessibilityLabel={`Hole ${hole.hole}, par ${hole.par}`}>
          <View style={styles.hudTop}>
            <Text style={[styles.holeNum, { fontFamily: display }]}>{hole.hole}</Text>
            <View style={styles.hudCopy}>
              <Text style={styles.kicker}>{`HOLE ${hole.hole} · PAR ${hole.par}`}</Text>
              <Text style={styles.hudMeta}>{`${teeSet?.name ?? 'White'} · ${teeSet?.role ?? ''} · ${toParLabel(toPar)}`}</Text>
            </View>
          </View>
          <View style={styles.yards}>
            <Yard label="FRONT" value={distances.front == null ? '—' : String(distances.front)} note="Estimated" face={display} />
            <Yard label="CENTER" value={String(distances.center)} note="Card" face={display} />
            <Yard label="BACK" value={distances.back == null ? '—' : String(distances.back)} note="Estimated" face={display} />
          </View>
          <View style={styles.skyRow}>
            <Text style={styles.skyText} numberOfLines={2}>
              {sky.available ? `${Math.round(sky.temperatureF)}° · ${wind?.phrase ?? 'Wind unavailable'}` : 'Weather unavailable'}
              {sky.available && sky.precipInPerHour != null && sky.precipInPerHour > 0 ? ` · ${sky.precipInPerHour} in/hr` : ''}
            </Text>
            {plays.yards != null ? (
              <Text style={styles.plays}>{`PLAYS LIKE ${formatYards(plays.yards)} · Estimated`}</Text>
            ) : (
              <Text style={styles.plays}>{`Slope ${hole.slopeAdjustYd > 0 ? '+' : ''}${hole.slopeAdjustYd} yd · Estimated`}</Text>
            )}
          </View>
          {sky.available ? (
            <Pressable accessibilityRole="link" accessibilityLabel="Apple Weather legal attribution" onPress={() => void Linking.openURL(WEATHERKIT_LEGAL_URL)}>
              <Text style={styles.apple}>Apple Weather</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={{ flex: 1 }} />

        <View style={[styles.drawer, { height: drawerHeight }]}>
          <Text style={styles.tip} numberOfLines={3}>{hole.tip}</Text>
          <ScrollView style={styles.drawerScroll} contentContainerStyle={styles.drawerBody}>
            {drawer !== 'peek' ? (
              <View>
                <Text style={styles.section}>CADDIE</Text>
                <Text style={styles.body}>{hole.secret}</Text>
                <Text style={styles.section}>HAZARDS · ESTIMATED</Text>
                {hole.hazards.length === 0 ? <Text style={styles.body}>Nothing mapped close to the line. A blank map is not a clear hole.</Text> : null}
                {hole.hazards.slice(0, 6).map((hazard, index) => (
                  <Text key={`${hazard.kind}-${index}`} style={styles.body}>{hazardLine(hazard, tee)}</Text>
                ))}
                {hole.landing?.[tee] ? (
                  <Text style={styles.body}>{`Drive ${hole.landing[tee]!.window_yd.join('–')} leaves ${hole.landing[tee]!.leaves_to_center_yd.join('–')} · Estimated`}</Text>
                ) : null}
              </View>
            ) : null}
            {drawer === 'full' ? (
              <View>
                <Text style={styles.section}>GREEN</Text>
                {notesFor(hole, ['green', 'pins']).map((note) => (
                  <Text key={note.text} style={styles.body}>{note.text}</Text>
                ))}
                <Text style={styles.section}>{`GREEN ${hole.greenDepthYd} × ${hole.greenWidthYd} YD · ESTIMATED`}</Text>
                <Text style={styles.section}>SCORECARD</Text>
                {auburnCourse.holes.map((item, index) => (
                  <Pressable
                    key={item.hole}
                    accessibilityRole="button"
                    accessibilityLabel={`Go to hole ${item.hole}`}
                    onPress={() => setHoleNumber(item.hole)}
                    style={styles.cardRow}
                  >
                    <Text style={[styles.cardHole, { fontFamily: display }]}>{item.hole}</Text>
                    <Text style={styles.body}>{`Par ${item.par}`}</Text>
                    <Text style={[styles.cardScore, { fontFamily: display }]}>{strokes[index] == null ? '—' : String(strokes[index])}</Text>
                  </Pressable>
                ))}
                <Text style={styles.section}>LOCAL</Text>
                {auburnCourse.localNotes
                  .filter((note) => note.kind === 'official')
                  .map((note) => (
                    <Text key={note.text} style={styles.body}>{note.text}</Text>
                  ))}
                <Text style={styles.credit}>{auburnCourse.attribution.osm}</Text>
                <Text style={styles.credit}>{auburnCourse.attribution.card}</Text>
              </View>
            ) : null}
          </ScrollView>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
            {auburnCourse.holes.map((item) => {
              const on = item.hole === hole.hole;
              return (
                <Pressable
                  key={item.hole}
                  accessibilityRole="button"
                  accessibilityLabel={`Hole ${item.hole}`}
                  accessibilityState={{ selected: on }}
                  onPress={() => setHoleNumber(item.hole)}
                  style={[styles.stripHit, on && styles.stripOn]}
                >
                  <Text style={[styles.stripNum, { fontFamily: display }, on && styles.stripNumOn]}>{item.hole}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.actions}>
            <Hit label="Previous hole" text="Prev" disabled={hole.hole === 1} onPress={() => setHoleNumber((value) => Math.max(1, value - 1))} />
            <Hit label="Lower score" text="−" onPress={() => setStrokes((current) => current.map((value, index) => (index === hole.hole - 1 ? lowerScore(value, hole.par) : value)))} />
            <Hit
              label="Score"
              text={strokes[hole.hole - 1] == null ? 'Score' : String(strokes[hole.hole - 1])}
              accent
              face={display}
              onPress={() => setStrokes((current) => current.map((value, index) => (index === hole.hole - 1 ? applyScore(value, hole.par) : value)))}
            />
            {hole.hole === 18 ? (
              <Hit label="Finish" text="Finish" onPress={finish} />
            ) : (
              <Hit label="Next hole" text="Next" onPress={() => setHoleNumber((value) => Math.min(18, value + 1))} />
            )}
          </View>
          <View style={styles.actions}>
            <Hit label="Exit" text="Exit" onPress={() => router.replace('/courses')} />
            <Hit label="Change tee" text="Tee" onPress={() => setTeesOpen(true)} />
            {drawer !== 'peek' ? <Hit label="Fewer notes" text="Less" onPress={() => setDrawer((value) => moveDrawer(value, 'collapse'))} /> : null}
            {drawer !== 'full' ? <Hit label="More notes" text="Notes" onPress={() => setDrawer((value) => moveDrawer(value, 'expand'))} /> : null}
          </View>
        </View>
      </SafeAreaView>

      {teesOpen ? (
        <View style={styles.sheetScrim}>
          <View style={styles.sheet}>
            <Text style={styles.kicker}>TEES</Text>
            <Text style={[styles.sheetTitle, { fontFamily: display }]}>2022 CARD</Text>
            {auburnCourse.tees.map((item) => (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                accessibilityLabel={`${item.name} tees`}
                accessibilityState={{ selected: item.key === tee }}
                onPress={() => {
                  setTee(item.key);
                  setTeesOpen(false);
                }}
                style={[styles.teeHit, item.key === tee && styles.teeOn]}
              >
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

function Yard({ label, value, note, face }: { label: string; value: string; note: string; face: string }) {
  return (
    <View style={styles.yard}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={[styles.yardValue, { fontFamily: face }]}>{value}</Text>
      <Text style={styles.factLabel}>{note}</Text>
    </View>
  );
}

function Hit({
  label,
  text,
  onPress,
  disabled,
  accent,
  face,
}: {
  label: string;
  text: string;
  onPress: () => void;
  disabled?: boolean;
  accent?: boolean;
  face?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled === true }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.hit, accent && styles.hitAccent, disabled && styles.hitOff]}
    >
      <Text style={[styles.hitText, accent && styles.hitTextAccent, face ? { fontFamily: face, fontSize: 22 } : null]} numberOfLines={1}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.navy },
  safe: { flex: 1, paddingHorizontal: 10 },
  hud: {
    marginTop: 6,
    backgroundColor: 'rgba(247,245,242,0.9)',
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  hudTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  holeNum: { color: colors.navy, fontSize: 42, lineHeight: 44, width: 48 },
  hudCopy: { flex: 1 },
  kicker: { color: colors.navy, fontFamily: font.family, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  hudMeta: { color: colors.muted, fontFamily: font.family, fontSize: 13, marginTop: 2 },
  yards: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  yard: { alignItems: 'center', minWidth: 72 },
  yardValue: { color: colors.navy, fontSize: 32, lineHeight: 34 },
  factLabel: { color: colors.muted, fontFamily: font.family, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  skyRow: { marginTop: 2 },
  skyText: { color: colors.text, fontFamily: font.family, fontSize: 13, fontWeight: '700' },
  plays: { color: colors.navy, fontFamily: font.family, fontSize: 13, fontWeight: '800' },
  apple: { color: colors.navy, fontFamily: font.family, fontSize: 12, fontWeight: '700', textDecorationLine: 'underline', marginTop: 2 },
  drawer: {
    backgroundColor: 'rgba(247,245,242,0.94)',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    overflow: 'hidden',
  },
  drawerScroll: { flex: 1 },
  drawerBody: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 8 },
  tip: { color: colors.navy, fontFamily: font.family, fontSize: 15, lineHeight: 20, fontWeight: '700', paddingHorizontal: 12, paddingTop: 12 },
  section: { color: colors.muted, fontFamily: font.family, fontSize: 11, fontWeight: '800', letterSpacing: 0.7, marginTop: 10 },
  body: { color: colors.text, fontFamily: font.family, fontSize: 14, lineHeight: 19, marginTop: 4 },
  cardRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  cardHole: { color: colors.navy, fontSize: 24, width: 36 },
  cardScore: { color: colors.navy, fontSize: 24, width: 40, textAlign: 'right' },
  credit: { color: colors.muted, fontFamily: font.family, fontSize: 11, marginTop: 8 },
  strip: { paddingHorizontal: 8, gap: 6, alignItems: 'center' },
  stripHit: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  stripOn: { backgroundColor: signal.go },
  stripNum: { color: colors.navy, fontSize: 22 },
  stripNumOn: { color: colors.navy },
  actions: { flexDirection: 'row', gap: 6, paddingHorizontal: 8, paddingBottom: 6 },
  hit: {
    flex: 1,
    minHeight: 56,
    minWidth: 56,
    borderRadius: 14,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  hitAccent: { backgroundColor: signal.go },
  hitOff: { opacity: 0.35 },
  hitText: { color: colors.white, fontFamily: font.family, fontSize: 12, fontWeight: '800', textAlign: 'center' },
  hitTextAccent: { color: colors.navy },
  sheetScrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(11,31,58,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: 'rgba(247,245,242,0.98)', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16 },
  sheetTitle: { color: colors.navy, fontSize: 40, lineHeight: 42, marginBottom: 8 },
  teeHit: {
    minHeight: 64,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  teeOn: { borderColor: colors.navy, backgroundColor: '#E7F6C8' },
  teeName: { color: colors.navy, fontFamily: font.family, fontSize: typeScale.body, fontWeight: '800' },
  teeYards: { color: colors.navy, fontSize: 28 },
  primary: { minHeight: 56, borderRadius: 16, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  primaryText: { color: colors.white, fontFamily: font.family, fontSize: typeScale.body, fontWeight: '800' },
  summaryWrap: { flex: 1, justifyContent: 'flex-end', padding: 16 },
  summary: { backgroundColor: 'rgba(247,245,242,0.94)', borderRadius: 24, padding: 16 },
  summaryTitle: { color: colors.navy, fontSize: 56, lineHeight: 56 },
  gross: { color: colors.navy, fontSize: 72, lineHeight: 74 },
  sub: { color: colors.muted, fontFamily: font.family, fontSize: typeScale.body, marginBottom: 12 },
});
