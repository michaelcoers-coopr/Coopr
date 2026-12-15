import { useRoundPolicy } from '../../../src/round-policy';
import { useHoleDecision, DecisionEvidence } from '../../../src/caddie-decision-view';
import { useTalkCaddie } from '../../../src/talk-overlay';
import { useEffect, useRef, useState } from 'react';
import { Redirect, Stack, router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { caddieSummary, presentCaddie } from '@coopr/course';
import { colors, font, signal } from '@coopr/tokens';
import { archiveRound } from '../../../src/analysis/archive';
import { readCourseWeather } from '../../../src/auburn-weather';
import { COURSE_CARDS } from '../../../src/courses/generated/scorecards';
import { clearCourseOpen, readCourseOpen, saveCourseOpen } from '../../../src/course-round';
import { useDisplayFace } from '../../../src/design/display-font';
import { courseIsPlayable, dedicatedPlayPath } from '../../../src/imagery/access';
import { FixtureBanner, fixturePlay } from '../../../src/imagery/fixture-views';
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
  const fixture = fixturePlay(params.fixture);
  const id = typeof courseId === 'string' ? courseId : '';
  const dedicated = dedicatedPlayPath(id);
  const card = cardFor(id);
  const display = useDisplayFace();
  const saved = readCourseOpen(id);
  const [holeNumber, setHoleNumber] = useState(saved?.hole ?? 1);
  const [strokes, setStrokes] = useState<Array<number | null>>(saved?.strokes ?? EMPTY);
  const [picked, setPicked] = useState<ImageryView | null>(null);
  const [revision, setRevision] = useState<ScoreMark | null>(null);
  const [done, setDone] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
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
  const rules = useRoundPolicy(id, !done && !dedicated && card != null && courseIsPlayable(card));
  const roundId = useRef(`${id}-${Date.now()}`);
  const activeHole = card?.holes[holeNumber - 1] ?? card?.holes[0];
  const checked = useHoleDecision({ courseId: id, roundId: roundId.current, hole: holeNumber,
    tee: card?.teeName ?? '', cardYards: activeHole?.yards ?? null, policy: rules.policy });
  const talk = useTalkCaddie({ hole: holeNumber, par: activeHole?.par ?? null, gpsYards: null,
    policy: rules.policy, decision: checked.decision, decisionKey: checked.key,
    onScore: (target, next) => { setRevision(null); const scored = strokes.map((value, index) => index === target - 1 ? next : value); setStrokes(scored); saveCourseOpen(id, { hole: holeNumber, strokes: scored }); },
    onPutts: () => undefined, onSetClub: () => undefined, onMiss: () => undefined,
    onNext: () => { const next = Math.min(card?.holeCount ?? 18, holeNumber + 1); setHoleNumber(next); saveCourseOpen(id, { hole: next, strokes }); },
  });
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
  const choice = fixture.choice ?? live;
  const view = persistedView(choice, picked);
  const pictureCourse = fixture.pictureCourse(view, card.id);
  const remember = (nextHole: number, nextStrokes: Array<number | null>) => {
    saveCourseOpen(card.id, { hole: nextHole, strokes: nextStrokes });
  };
  const recap = roundRecap(card.holes.map((item) => ({ number: item.hole, par: item.par, strokes: strokes[item.hole - 1] ?? null })));
  if (done) {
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
        background={rules.mode === 'practice' ? <HolePicture course={pictureCourse} hole={hole.hole} kind={view} label={fixture.on ? `Hole ${hole.hole} fixture` : `Hole ${hole.hole} at ${card.name}`} /> : <View style={{ flex: 1, backgroundColor: '#0B1F3A' }} />}
        overlay={(
          <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            <FixtureBanner on={fixture.on} />
            <ViewSelector choice={choice} selected={view} onSelect={setPicked} />
          </View>
        )}
        courseName={card.name}
        hole={hole.hole}
        par={hole.par}
        teeName={card.teeName}
        yardage={checked.decision.rawYards}
        yardageSource={checked.manual ? 'Manual' : 'Card'}
        playsLike={null}
        weatherLabel={weather}
        caddieLine={checked.decision.action}
        caddieReason={checked.decision.reason}
        strategy={<View>{checked.editor}<DecisionEvidence decision={checked.decision} distance={checked.distance} /></View>}
        onPolicy={rules.open}
        onAsk={talk.open}
        credit={view ? resolveHoleImagery(pictureCourse, hole.hole, view).attribution : ''}
        strokes={strokes[hole.hole - 1] ?? null}
        revision={revision}
        onRevert={() => {
          if (!revision) return;
          const reverted = revertScore(strokes, revision);
          setStrokes(reverted);
          remember(hole.hole, reverted);
          setRevision(null);
        }}
        scorecard={recap}
        onScore={(next, target = hole.hole) => {
          const mark = markScore(target, strokes[target - 1] ?? null);
          const scored = strokes.map((value, index) => (index === target - 1 ? next : value));
          setRevision(mark);
          setStrokes(scored);
          remember(hole.hole, scored);
        }}
        onSelectHole={(next) => { setHoleNumber(next); remember(next, strokes); }}
        onExit={() => setConfirmExit(true)}
        onNext={() => {
          if (hole.hole === card.holeCount) { clearCourseOpen(card.id); setDone(true); }
          else { setHoleNumber(hole.hole + 1); remember(hole.hole + 1, strokes); }
        }}
        nextLabel={hole.hole === card.holeCount ? 'Finish' : 'Next hole'}
      />
      {rules.dialog}
      {talk.overlay}
      {confirmExit ? (
        <View style={styles.sheetScrim}>
          <View style={styles.sheet}>
            <Text style={styles.body}>Scores stay on this phone.</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Leave round" onPress={() => { saveCourseOpen(card.id, { hole: hole.hole, strokes }); router.replace('/'); }} style={styles.leave}>
              <Text style={styles.leaveText}>Leave round</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Keep playing" onPress={() => setConfirmExit(false)} style={styles.keep}>
              <Text style={styles.keepText}>Keep playing</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  play: { flex: 1, backgroundColor: colors.navy },
  sheetScrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(4,10,24,0.55)', justifyContent: 'flex-end', zIndex: 60 },
  sheet: { backgroundColor: 'rgba(255,255,255,0.96)', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16 },
  body: { color: colors.navy, fontFamily: font.family, fontSize: 15, lineHeight: 20 },
  leave: { minHeight: 56, borderRadius: 16, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  leaveText: { color: colors.white, fontFamily: font.family, fontSize: 16, fontWeight: '800' },
  keep: { minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  keepText: { color: colors.navy, fontFamily: font.family, fontSize: 16, fontWeight: '800' },
  missing: { flex: 1, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { color: colors.white, fontSize: 40 },
  gross: { color: colors.white, fontSize: 72 },
  missingText: { color: colors.white, fontFamily: font.family, fontSize: 16, textAlign: 'center' },
  exit: { marginTop: 24, minHeight: 56, minWidth: 160, backgroundColor: signal.go, alignItems: 'center', justifyContent: 'center' },
  exitText: { color: colors.navy, fontFamily: font.family, fontSize: 16 },
});
