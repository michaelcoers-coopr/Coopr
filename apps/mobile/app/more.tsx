import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, font } from '@coopr/tokens';
import { router } from 'expo-router';
import { AppTabs } from '../src/home/tabs';
import { Button, Card, Choice, Muted, Screen, Title } from '../src/ui';
import { bootDatabase } from '../src/boot-db';
import { useLocalStore } from '../src/local-store';
import { useTalkPrefs } from '../src/talk-prefs';
import { AERIAL_CREDIT } from '../src/aerial/project';
import { AI_ATTRIBUTION } from '../src/bag-scan/copy';

function MoreLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.arrow}>›</Text>
    </Pressable>
  );
}

export default function MoreScreen() {
  const { founderTools, displayName, caddieName, personalityLabel, voice, setVoice, startNewRound, unit, setUnit, conditions, setConditions } = useLocalStore();
  const talk = useTalkPrefs();
  const [armed, setArmed] = useState(false);
  const [dbStatus, setDbStatus] = useState('Opening the on-device course cache…');

  useEffect(() => {
    let cancelled = false;
    bootDatabase()
      .then((status) => {
        if (!cancelled) setDbStatus(status);
      })
      .catch(() => {
        if (!cancelled) setDbStatus('Local database unavailable on this runtime. The round still stays on this device.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <View style={{ flex: 1 }}>
    <Screen>
      <Title>More</Title>
      <Text accessibilityRole="header" style={styles.heading}>PRACTICE</Text>
      <View style={styles.list}>
        <MoreLink label="Swing review" onPress={() => router.push('/swing')} />
        <MoreLink label="Analysis" onPress={() => router.push('/analysis')} />
        <MoreLink label="Debrief" onPress={() => router.push('/debrief')} />
      </View>
      <Text accessibilityRole="header" style={styles.heading}>ON THE COURSE</Text>
      <View style={styles.list}>
        <MoreLink label="Scorecard" onPress={() => router.push('/scorecard')} />
        <MoreLink label="Game plan" onPress={() => router.push('/plan')} />
        <MoreLink label="Foursome games" onPress={() => router.push('/games')} />
      </View>
      <Text accessibilityRole="header" style={styles.heading}>CLUBS &amp; DISTANCES</Text>
      <View style={styles.list}>
        <MoreLink label="Bag" onPress={() => router.push('/bag')} />
        <MoreLink label="Wedge matrix" onPress={() => router.push('/wedges')} />
        <MoreLink label="Add from photos" onPress={() => router.push('/import')} />
      </View>
      <Text accessibilityRole="header" style={styles.heading}>SETTINGS &amp; SUPPORT</Text>
      <View style={styles.list}>
        <MoreLink label="Send feedback" onPress={() => router.push('/feedback')} />
        <MoreLink label="Privacy" onPress={() => router.push('/privacy')} />
        <MoreLink label="Caddie" onPress={() => router.push('/caddie')} />
      </View>
      <Card>
        <Muted>Caddie voice. Chirpy is the default. Chill keeps the quieter line. Both use the numbers you actually have.</Muted>
        <Choice label="Chirpy" selected={voice === 'chirpy'} onPress={() => setVoice('chirpy')} />
        <Choice label="Chill" selected={voice === 'chill'} onPress={() => setVoice('chill')} />
      </Card>
      <Card>
        <Muted>Hands-free keeps listening after the caddie finishes. Callouts speak one short line at a new tee, or within 30 yards of the last mark. Both stay off until you turn them on, and both use only numbers you already have.</Muted>
        <Choice label={talk.handsFree ? 'Hands-free is on' : 'Hands-free is off'} selected={talk.handsFree} onPress={() => talk.setHandsFree(!talk.handsFree)} />
        <Choice label={talk.callouts ? 'Callouts are on' : 'Callouts are off'} selected={talk.callouts} onPress={() => talk.setCallouts(!talk.callouts)} />
      </Card>
      {founderTools ? <Button label="Course quality" tone="ghost" onPress={() => router.push('/course')} /> : null}
      <Button
        label={conditions.usePlaysLike ? 'Plays-like is on' : 'Plays-like is off'}
        tone="ghost"
        onPress={() => setConditions({ usePlaysLike: !conditions.usePlaysLike })}
      />
      <Button label={unit === 'yd' ? 'Showing yards' : 'Showing meters'} tone="ghost" onPress={() => setUnit(unit === 'yd' ? 'm' : 'yd')} />
      <Card>
        <Muted>Auburn and High Cedars are both on this phone. Plays-like can be switched off here.</Muted>
        <Muted>{AERIAL_CREDIT}</Muted>
        <Muted>Every hole uses a stylized 2023 aerial. It is not a true-colour photo and not current conditions. Sample numbers stay labeled Sample.</Muted>
        <Muted>{AI_ATTRIBUTION}</Muted>
        <Muted>{dbStatus}</Muted>
        {founderTools ? <Muted>{`${displayName}. Caddie ${caddieName}, ${personalityLabel}.`}</Muted> : <Muted>Public shell.</Muted>}
      </Card>
      {founderTools ? <Button label="Founder verification" tone="ghost" onPress={() => router.push('/founder')} /> : null}
      <Button
        label={armed ? 'Clear scores' : 'New round'}
        tone="ghost"
        onPress={() => {
          if (!armed) {
            setArmed(true);
            return;
          }
          startNewRound();
          setArmed(false);
          router.push('/play');
        }}
      />
      {armed ? <Muted>Tap clear scores to wipe the strokes, the putts, the penalties, the hole, and the marked shots. Finished rounds stay in Analysis. Wedge carries stay.</Muted> : null}
    </Screen>
    <AppTabs current="more" />
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { color: colors.muted, fontFamily: font.family, fontSize: 13, fontWeight: '800', letterSpacing: 1 },
  list: { overflow: 'hidden', borderRadius: 18, backgroundColor: colors.line, padding: 1, gap: 1 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.white },
  pressed: { backgroundColor: colors.bg },
  label: { flex: 1, color: colors.navy, fontFamily: font.family, fontWeight: '700', fontSize: 17 },
  arrow: { color: colors.muted, fontSize: 24, fontWeight: '600' },
});
