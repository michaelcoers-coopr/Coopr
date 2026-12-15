import { RoundCard } from '../src/home/round-card';
import { newestFirst } from '../src/home/history';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { colors } from '@coopr/tokens';
import { homeRoundSummary } from '../src/analysis/home-rounds';
import { readArchive } from '../src/analysis/archive';
import type { StoredRound } from '../src/analysis/from-round';
import { subscribeDevice } from '../src/device-store';
import { AppTabs } from '../src/home/tabs';
import { Muted, Screen, Title } from '../src/ui';

export default function RoundsScreen() {
  const [archive, setArchive] = useState<StoredRound[]>([]);
  useEffect(() => {
    const pull = () => setArchive(readArchive());
    pull();
    return subscribeDevice(pull);
  }, []);
  const rows = newestFirst(archive);
  const summary = homeRoundSummary(archive);
  return (
    <View style={styles.screen}>
    <Screen>
      <Stack.Screen options={{ title: 'Rounds', headerShown: false }} />
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} style={styles.back}>
        <Text style={styles.backText}>Back</Text>
      </Pressable>
      <Title>Rounds</Title>
      {summary.trend && <Muted>Last 3 · {summary.trend}. {summary.disclaimer}</Muted>}
      {rows.length === 0 ? <Muted>No rounds yet. Your first one lands here.</Muted> : null}
      {rows.map(round => <RoundCard key={round.id} round={round} />)}
      <View style={styles.spacer} />
    </Screen>
    <View style={styles.tabs}><AppTabs current="rounds" /></View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  tabs: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  spacer: { height: 72 },
  back: { minWidth: 56, minHeight: 56, justifyContent: 'center' },
  backText: { color: colors.navy, fontSize: 17 },
});
