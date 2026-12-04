import { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { auburnCourse } from '@coopr/course';
import { colors, font, type } from '@coopr/tokens';
import { FittedCover, auburnRender } from '../../src/auburn-renders';
import { useDisplayFace } from '../../src/design/display-font';

export default function AuburnIntro() {
  const display = useDisplayFace();
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const html = document.documentElement;
    const body = document.body;
    const previous = [html.style.overflow, body.style.overflow];
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    return () => {
      html.style.overflow = previous[0] ?? '';
      body.style.overflow = previous[1] ?? '';
    };
  }, []);
  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <FittedCover source={auburnRender(1)} label="Auburn Golf Course, first hole" />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.top}>
          <Text style={[styles.mark, { fontFamily: display }]}>COOPR</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Home" onPress={() => router.replace('/')} style={styles.back}>
            <Text style={styles.backText}>Home</Text>
          </Pressable>
        </View>
        <View style={styles.card}>
          <Text style={styles.kicker}>PANTHERS CHAMPIONSHIP</Text>
          <Text style={[styles.title, { fontFamily: display }]}>AUBURN</Text>
          <Text style={styles.sub}>Golf Course · Auburn, Washington</Text>
          <View style={styles.facts}>
            <Fact label="PAR" value={String(auburnCourse.par)} face={display} />
            <Fact label="BLUE" value="6,314" face={display} />
            <Fact label="WHITE" value="6,034" face={display} />
            <Fact label="GOLD" value="5,119" face={display} />
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Play Auburn" onPress={() => router.replace('/auburn/play')} style={styles.play}>
            <Text style={styles.playText}>Play Auburn</Text>
          </Pressable>
          <Text style={styles.credit}>© OpenStreetMap contributors · ODbL</Text>
        </View>
      </SafeAreaView>
    </View>
  );
}

function Fact({ label, value, face }: { label: string; value: string; face: string }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={[styles.factValue, { fontFamily: face }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.navy, overflow: 'hidden' },
  safe: { flex: 1, justifyContent: 'space-between', paddingHorizontal: 16 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  mark: { color: colors.white, fontSize: 28, letterSpacing: 1 },
  back: {
    width: 56,
    height: 56,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: 'rgba(247,245,242,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backText: { color: colors.navy, fontFamily: font.family, fontSize: type.body, fontWeight: '800' },
  card: {
    backgroundColor: 'rgba(247,245,242,0.92)',
    borderRadius: 24,
    padding: 16,
    marginBottom: 8,
  },
  kicker: { color: colors.navy, fontFamily: font.family, fontSize: type.caption, fontWeight: '800', letterSpacing: 1.2 },
  title: { color: colors.navy, fontSize: 64, lineHeight: 64, marginTop: 2 },
  sub: { color: colors.muted, fontFamily: font.family, fontSize: type.body, marginBottom: 12 },
  facts: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  fact: { alignItems: 'flex-start' },
  factLabel: { color: colors.muted, fontFamily: font.family, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  factValue: { color: colors.navy, fontSize: 22, lineHeight: 24 },
  play: {
    minHeight: 56,
    borderRadius: 16,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playText: { color: colors.white, fontFamily: font.family, fontSize: type.body, fontWeight: '800' },
  credit: { color: colors.muted, fontFamily: font.family, fontSize: 11, marginTop: 8 },
});
