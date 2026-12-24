import { Pressable, StyleSheet, Text } from 'react-native';
import { Stack, router } from 'expo-router';
import { auburnCourse, highCedarsCourse } from '@coopr/course';
import { colors, font, type } from '@coopr/tokens';
import { useDisplayFace } from '../src/design/display-font';
import { Card, Muted, Screen, Title } from '../src/ui';

export default function Courses() {
  const display = useDisplayFace();
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Courses', headerShown: true }} />
      <Title>Courses</Title>
      <Muted>Auburn and High Cedars. Both use the card for yardages.</Muted>
      <Card>
        <Text style={styles.kicker}>PLAYABLE</Text>
        <Text style={[styles.name, { fontFamily: display }]}>AUBURN</Text>
        <Text style={styles.place}>{`${auburnCourse.locality}, ${auburnCourse.region}`}</Text>
        <Text style={styles.meta}>{`Par ${auburnCourse.par} · Blue 6,314 · White 6,034 · Gold 5,119`}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Play Auburn" onPress={() => router.push('/auburn/play')} style={styles.play}>
          <Text style={styles.playText}>Play Auburn</Text>
        </Pressable>
      </Card>
      <Card>
        <Text style={styles.kicker}>PLAYABLE</Text>
        <Text style={[styles.name, { fontFamily: display }]}>HIGH CEDARS</Text>
        <Text style={styles.place}>{`${highCedarsCourse.locality}, ${highCedarsCourse.region}`}</Text>
        <Text style={styles.meta}>Par 72 · Blue 6,647 · White 6,260 · Gold 5,577 · Red 5,295</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Play High Cedars" onPress={() => router.push('/cedars/play')} style={styles.play}>
          <Text style={styles.playText}>Play High Cedars</Text>
        </Pressable>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  kicker: { color: colors.muted, fontFamily: font.family, fontSize: type.caption, fontWeight: '800', letterSpacing: 1 },
  name: { color: colors.navy, fontSize: 42, lineHeight: 46, marginTop: 4 },
  place: { color: colors.text, fontFamily: font.family, fontSize: type.body, marginTop: 4 },
  meta: { color: colors.muted, fontFamily: font.family, fontSize: type.caption, marginTop: 8, marginBottom: 12 },
  play: {
    minHeight: 56,
    borderRadius: 16,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  playText: { color: colors.white, fontFamily: font.family, fontSize: type.body, fontWeight: '800' },
});
