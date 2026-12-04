import { useEffect, useRef, useState } from 'react';
import { Redirect, Stack, router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { caddieSummary, presentCaddie } from '@coopr/course';
import { colors, font, signal } from '@coopr/tokens';
import { archiveRound } from '../../../src/analysis/archive';
import { readCourseWeather } from '../../../src/auburn-weather';
import { COURSE_CARDS } from '../../../src/courses/generated/scorecards';
import { clearCourseOpen, readCourseOpen, saveCourseOpen } from '../../../src/course-round';
import { useDisplayFace } from '../../../src/design/display-font';
import { courseFixturesEnabled, courseIsPlayable, dedicatedPlayPath } from '../../../src/imagery/access';
import { HolePicture } from '../../../src/imagery/picture';
import { resolveHoleImagery } from '../../../src/imagery/resolve';
import { ViewSelector } from '../../../src/imagery/selector';
import { persistedView, viewChoice, type ImageryView } from '../../../src/imagery/views';
import { markScore, revertScore, type ScoreMark } from '../../../src/hole/model';
import { roundRecap, toParLabel } from '../../../src/hole/recap';
import { HoleShell } from '../../../src/hole/shell';
import { shouldArchiveRound } from '../../../src/round-bridge';

const EMPTY: Array<number | null> = Array.from({ length: 18 }, () => null);

function cardFor(courseId: string) {
  return COURSE_CARDS.find((item) => item.id === courseId) ?? null;
}

/** One play screen for every packaged course. Sample Links is reachable here and is not listed on Courses. */
export default function CoursePlay() {
  const params = useLocalSearchParams<{ courseId: string; fixture?: string }>();
  const courseId = params.courseId;
  const fixture = params.fixture === 'views' && courseFixturesEnabled();
  const id = typeof courseId === 'string' ? courseId : '';
  const dedicated = dedicatedPlayPath(id);
  const card = cardFor(id);
  const display = useDisplayFace();
  const insets = useSafeAreaInsets();
  const saved = readCourseOpen(id);
  const [holeNumber, setHoleNumber] = useState(saved?.hole ?? 1);
  const [strokes, setStrokes] = useState<Array<number | null>>(saved?.strokes ?? EMPTY);
  const [picked, setPicked] = useState<ImageryView | null>(null);
  const [revision, setRevision] = useState<ScoreMark | null>(null);
  const [done, setDone] = useState(false);
  const [weather, setWeather] = useState('Unavailable');
  const archived = useRef(false);
  useEffect(() => {
    if (!card || card.lat == null || card.lng == null) return;
    let live = true;
    readCourseWeather(card.lat, card.lng).then((sky) => {
      if (live) setWeather(sky.available ? `${Math.round(sky.temperatureF)}°` : 'Unavailable');
    }).catch(() => { if (live) setWeather('Unavailable'); });
    return () => { live = false; };
  }, [card]);
  useEffect(() => {
    if (!done || !card || archived.current || !shouldArchiveRound(strokes)) return;
    archived.current = true;
    archiveRound({
      id: `${card.id}-${Date.now()}`,
      playedOn: new Date().toISOString().slice(0, 10),
      courseName: card.name,
      holes: card.holes.map((item) => ({
        number: item.hole, par: item.par, yards: item.yards, strokeIndex: null,
        strokes: strokes[item.hole - 1] ?? null, putts: null, penalties: null, fairway: null, gir: null,
      })),
    });
  }, [done, card, strokes]);
  if (dedicated) return <Redirect href={dedicated} />;
  if (!card || !courseIsPlayable(card)) {
    return (
      <View style={styles.missing}>
        <Text style={styles.missingText}>This course is not available.</Text>
      </View>
    );
  }
  const hole = card.holes[holeNumber - 1] ?? card.holes[0]!;
  const live = viewChoice(card.id, hole.hole);
  const choice = fixture
    ? { available: ['cinematic', 'tactical'] as ImageryView[], defaultView: 'cinematic' as ImageryView, showSelector: true }
    : live;
  const view = persistedView(choice, picked);
  const pictureCourse = fixture ? (view === 'tactical' ? 'high-cedars' : 'auburn') : card.id;
  const remember = (nextHole: number, nextStrokes: Array<number | null>) => {
    saveCourseOpen(card.id, { hole: nextHole, strokes: nextStrokes });
  };
  if (done) {
    const recap = roundRecap(card.holes.map((item) => ({ number: item.hole, par: item.par, strokes: strokes[item.hole - 1] ?? null })));
    return (
      <View style={styles.missing}>
        <Text style={[styles.title, { fontFamily: display }]}>{card.name.toUpperCase()}</Text>
        <Text style={[styles.gross, { fontFamily: display }]}>{recap.gross == null ? '—' : String(recap.gross)}</Text>
        <Text style={styles.missingText}>{recap.toPar == null ? 'No scores' : `${toParLabel(recap.toPar)} · ${recap.scored} holes`}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Exit" onPress={() => { clearCourseOpen(card.id); router.replace('/'); }} style={styles.exit}>
          <Text style={styles.exitText}>Exit</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={styles.play}>
      <Stack.Screen options={{ headerShown: false, headerBackVisible: false }} />
      <HoleShell
        background={<HolePicture course={pictureCourse} hole={hole.hole} kind={view} label={fixture ? `TEST FIXTURE - not approved. Hole ${hole.hole}` : `Hole ${hole.hole} at ${card.name}`} />}
        overlay={(
          <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            {fixture ? <Text style={[styles.fixture, { top: insets.top + 232 }]}>TEST FIXTURE - not approved</Text> : null}
            <ViewSelector choice={choice} selected={view} onSelect={setPicked} />
          </View>
        )}
        courseName={card.name}
        hole={hole.hole}
        par={hole.par}
        teeName={card.teeName}
        yardage={hole.yards}
        yardageSource="Card"
        playsLike={null}
        weatherLabel={weather}
        caddieLine={caddieSummary(presentCaddie([], { par: hole.par, lineYards: null, greenYards: hole.yards }))}
        credit={view ? resolveHoleImagery(pictureCourse, hole.hole, view).attribution : ''}
        strokes={strokes[hole.hole - 1] ?? null}
        revision={revision}
        onRevert={() => {
          if (!revision) return;
          setStrokes(revertScore(strokes, revision));
          setRevision(null);
        }}
        onScore={(next) => {
          const mark = markScore(hole.hole, strokes[hole.hole - 1] ?? null);
          const scored = strokes.map((value, index) => (index === hole.hole - 1 ? next : value));
          setRevision(mark);
          setStrokes(scored);
          remember(hole.hole, scored);
        }}
        onSelectHole={(next) => { setHoleNumber(next); remember(next, strokes); }}
        onExit={() => router.replace('/')}
        onNext={() => {
          if (hole.hole === card.holeCount) setDone(true);
          else { setHoleNumber(hole.hole + 1); remember(hole.hole + 1, strokes); }
        }}
        nextLabel={hole.hole === card.holeCount ? 'Finish' : 'Next hole'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  play: { flex: 1, backgroundColor: colors.navy },
  fixture: { position: 'absolute', left: 16, right: 16, textAlign: 'center', backgroundColor: colors.navy, color: colors.white, fontFamily: font.family, fontSize: 14, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 8 },
  missing: { flex: 1, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { color: colors.white, fontSize: 40 },
  gross: { color: colors.white, fontSize: 72 },
  missingText: { color: colors.white, fontFamily: font.family, fontSize: 16, textAlign: 'center' },
  exit: { marginTop: 24, minHeight: 56, minWidth: 160, backgroundColor: signal.go, alignItems: 'center', justifyContent: 'center' },
  exitText: { color: colors.navy, fontFamily: font.family, fontSize: 16 },
});
