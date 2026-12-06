import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { highCedarsCourse } from '@coopr/course';
import { colors, font, type } from '@coopr/tokens';
import { useDisplayFace } from '../../src/design/display-font';

export default function CedarsIntro() {
  const display = useDisplayFace();
  const blue = highCedarsCourse.tees.find((tee) => tee.key === 'blue');
  const white = highCedarsCourse.tees.find((tee) => tee.key === 'white');
  const gold = highCedarsCourse.tees.find((tee) => tee.key === 'gold');
  const red = highCedarsCourse.tees.find((tee) => tee.key === 'red');
  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false, headerBackVisible: false }} />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <Pressable accessibilityRole="button" accessibilityLabel="Home" onPress={() => router.replace('/')} style={styles.home}>
          <Text style={styles.homeText}>Home</Text>
        </Pressable>
        <View style={styles.card}>
          <Text style={styles.kicker}>ORTING, WASHINGTON</Text>
          <Text style={[styles.title, { fontFamily: display }]}>HIGH CEDARS</Text>
          <Text style={styles.sub}>Par 72. Yardages and ratings are the 2019 club card. OpenGolfAPI ratings are a separate third-party copy and are not shown.</Text>
          <Text style={styles.body}>{`Blue ${blue?.totalYards.toLocaleString('en-US')} · White ${white?.totalYards.toLocaleString('en-US')}`}</Text>
          <Text style={styles.body}>{`Gold ${gold?.totalYards.toLocaleString('en-US')} · the printed total is 5,579`}</Text>
          <Text style={styles.body}>{`Red ${red?.totalYards.toLocaleString('en-US')}`}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Play High Cedars" onPress={() => router.replace('/cedars/play')} style={styles.play}>
            <Text style={styles.playText}>Play High Cedars</Text>
          </Pressable>
          <Text style={styles.credit}>© OpenStreetMap contributors · ODbL</Text>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1, justifyContent: 'space-between', padding: 16 },
  home: { width: 56, height: 56, borderRadius: 16, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  homeText: { color: colors.white, fontFamily: font.family, fontSize: 12, fontWeight: '800' },
  card: { backgroundColor: colors.white, borderRadius: 24, padding: 16, borderWidth: 1, borderColor: colors.line },
  kicker: { color: colors.muted, fontFamily: font.family, fontSize: type.caption, fontWeight: '800', letterSpacing: 1 },
  title: { color: colors.navy, fontSize: 48, lineHeight: 50, marginTop: 4 },
  sub: { color: colors.navy, fontFamily: font.family, fontSize: type.body, lineHeight: 22, marginTop: 8 },
  body: { color: colors.navy, fontFamily: font.family, fontSize: 16, marginTop: 6 },
  play: { minHeight: 56, borderRadius: 16, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  playText: { color: colors.white, fontFamily: font.family, fontSize: type.body, fontWeight: '800' },
  credit: { color: colors.muted, fontFamily: font.family, fontSize: 11, marginTop: 8 },
});
