import { Pressable, StyleSheet, Text } from 'react-native';
import { router, Stack } from 'expo-router';
import { readArchive } from '../src/analysis/archive';
import { loadPlayCourse } from '../src/courses/pick';
import { eventRoundPars, parForHole } from '../src/events/card';
import { RecapBody, type RecapHole } from '../src/design/recap-view';
import { useLocalStore } from '../src/local-store';
import { Screen, Title } from '../src/ui';

export default function RecapScreen() {
  const { holes, putts, fairways, girs, startNewRound, courseKey, gameNote, roundId } = useLocalStore();
  const savedNote = gameNote ?? readArchive().find((item) => item.id === roundId)?.gameNote ?? null;
  const card = loadPlayCourse(courseKey).record.scorecard;
  const eventPars = eventRoundPars();
  const rows: RecapHole[] = holes.map((strokes, index) => ({
    strokes,
    par: parForHole(index + 1, eventPars, card.find((hole) => hole.holeNumber === index + 1)?.par ?? null),
    putts: putts[index] ?? null,
    fairway: fairways[index] ?? null,
    gir: girs[index] ?? null,
  }));
  return (
    <Screen
      footer={
        <>
          <Pressable accessibilityRole="button" accessibilityLabel="Past rounds" onPress={() => router.push('/rounds')} style={styles.link}>
            <Text style={styles.linkText}>Past rounds</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Done"
            testID="recap-done"
            onPress={() => {
              startNewRound();
              router.replace('/');
            }}
            style={styles.done}
          >
            <Text style={styles.doneText}>Done</Text>
          </Pressable>
        </>
      }
    >
      <Stack.Screen options={{ headerShown: false, title: 'Recap' }} />
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}>
        <Text style={styles.backText}>‹ Back</Text>
      </Pressable>
      <Title>Round recap</Title>
      <RecapBody holes={rows} />
      {savedNote ? <Text style={styles.game}>{savedNote}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', minWidth: 56, minHeight: 56, justifyContent: 'center', paddingRight: 12 },
  backText: { color: '#0B1F3A', fontSize: 17, fontWeight: '700' },
  link: { minHeight: 56, minWidth: 56, justifyContent: 'center' },
  game: { color: '#0B1F3A', fontSize: 18, lineHeight: 24, fontWeight: '800' },
  linkText: { color: '#0B1F3A', fontSize: 16, fontWeight: '800', textDecorationLine: 'underline' },
  done: { minHeight: 56, minWidth: 88, borderRadius: 16, backgroundColor: '#C8102E', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  doneText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
});
