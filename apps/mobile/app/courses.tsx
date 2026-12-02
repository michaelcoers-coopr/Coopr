import { Pressable, StyleSheet, Text } from 'react-native';
import { Stack, router } from 'expo-router';
import { auburnCourse } from '@coopr/course';
import { colors, font, signal, type } from '@coopr/tokens';
import { useDisplayFace } from '../src/design/display-font';
import { Card, Muted, Screen, Title } from '../src/ui';

export default function Courses() {
  const display = useDisplayFace();
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Courses', headerShown: true }} />
      <Title>Courses</Title>
      <Muted>Panthers championship. Auburn is the round on this phone.</Muted>
      <Card>
        <Text style={styles.kicker}>PLAYABLE</Text>
        <Text style={[styles.name, { fontFamily: display }]}>AUBURN</Text>
        <Text style={styles.place}>{`${auburnCourse.locality}, ${auburnCourse.region}`}</Text>
        <Text style={styles.meta}>{`Par ${auburnCourse.par} · Blue 6,314 · White 6,034 · Gold 5,119`}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Play Auburn" onPress={() => router.push('/auburn')} style={styles.play}>
          <Text style={styles.playText}>Play Auburn</Text>
        </Pressable>
      </Card>
      <Card>
        <Text style={styles.kicker}>NOT IN THIS BUILD</Text>
        <Text style={[styles.name, { fontFamily: display }]}>HIGH CEDARS</Text>
        <Text style={styles.place}>Orting, WA</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="High Cedars coming soon"
          accessibilityState={{ disabled: true }}
          disabled
          style={styles.soon}
        >
          <Text style={styles.soonText}>Coming soon</Text>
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
  soon: {
    minHeight: 56,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    backgroundColor: colors.bg,
  },
  soonText: { color: signal.hazard, fontFamily: font.family, fontSize: type.body, fontWeight: '800' },
});
