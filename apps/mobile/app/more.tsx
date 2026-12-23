import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, font } from '@coopr/tokens';
import { router, Stack, useFocusEffect } from 'expo-router';
import { AppTabs, NavigationList, NavigationRow } from '../src/home/tabs';
import { Button, Card, Choice, Muted, Title } from '../src/ui';
import { bootDatabase } from '../src/boot-db';
import { useLocalStore } from '../src/local-store';
import { useTalkPrefs } from '../src/talk-prefs';
import { AERIAL_CREDIT } from '../src/aerial/project';
import { AI_ATTRIBUTION } from '../src/bag-scan/copy';

export default function MoreScreen() {
  const { founderTools, displayName, caddieName, personalityLabel, voice, setVoice, startNewRound, unit, setUnit, conditions, setConditions } = useLocalStore();
  const talk = useTalkPrefs();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const insets = useSafeAreaInsets();
  const [armed, setArmed] = useState(false);
  const [dbStatus, setDbStatus] = useState('Opening the on-device course cache…');

  useFocusEffect(useCallback(() => {
    setArmed(false);
  }, []));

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
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.header}>
        <Title>More</Title>
      </View>
      <ScrollView ref={scroll} style={styles.scroll} contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.heading}>PRACTICE</Text>
        <NavigationList>
          {process.env.EXPO_PUBLIC_FOUNDER_TOOLS === '1' ? <NavigationRow label="Swing review" onPress={() => router.push('/swing')} /> : null}
          <NavigationRow label="Analysis" onPress={() => router.push('/analysis')} />
          <NavigationRow label="Debrief" onPress={() => router.push('/debrief')} />
        </NavigationList>
        <Text accessibilityRole="header" style={styles.heading}>ON THE COURSE</Text>
        <NavigationList>
          <NavigationRow label="Scorecard" onPress={() => router.push('/scorecard')} />
          <NavigationRow label="Game plan" onPress={() => router.push('/plan')} />
          <NavigationRow label="Foursome games" onPress={() => router.push('/games')} />
        </NavigationList>
        <Text accessibilityRole="header" style={styles.heading}>CLUBS &amp; DISTANCES</Text>
        <NavigationList>
          <NavigationRow label="Bag" onPress={() => router.push('/bag')} />
          <NavigationRow label="Wedge matrix" onPress={() => router.push('/wedges')} />
          <NavigationRow label="Add from photos" onPress={() => router.push('/import')} />
        </NavigationList>
        <Text accessibilityRole="header" style={styles.heading}>SETTINGS &amp; SUPPORT</Text>
        <NavigationList>
          <NavigationRow label="Send feedback" onPress={() => router.push('/feedback')} />
          <NavigationRow label="Privacy" onPress={() => router.push('/privacy')} />
          <NavigationRow label="Caddie" onPress={() => router.push('/caddie')} />
        </NavigationList>
        <Text accessibilityRole="header" style={styles.heading}>CADDIE VOICE</Text>
        <Card>
          <Muted>Chirpy adds commentary. Choose Chill for shorter calls.</Muted>
          <Choice label="Chirpy" selected={voice === 'chirpy'} onPress={() => setVoice('chirpy')} />
          <Choice label="Chill" selected={voice === 'chill'} onPress={() => setVoice('chill')} />
        </Card>
        <Card>
          <Muted>Hands-free keeps listening after each reply. Callouts speak at a new tee or within 30 yards of your last mark.</Muted>
          <Choice label={talk.handsFree ? 'Hands-free is on' : 'Hands-free is off'} selected={talk.handsFree} onPress={() => talk.setHandsFree(!talk.handsFree)} />
          <Choice label={talk.callouts ? 'Callouts are on' : 'Callouts are off'} selected={talk.callouts} onPress={() => talk.setCallouts(!talk.callouts)} />
        </Card>
        <Text accessibilityRole="header" style={styles.heading}>DISTANCE SETTINGS</Text>
        <Button
          label={conditions.usePlaysLike ? 'Plays-like is on' : 'Plays-like is off'}
          tone="ghost"
          onPress={() => setConditions({ usePlaysLike: !conditions.usePlaysLike })}
        />
        <Button label={unit === 'yd' ? 'Showing yards' : 'Showing meters'} tone="ghost" onPress={() => setUnit(unit === 'yd' ? 'm' : 'yd')} />
        <Text accessibilityRole="header" style={styles.heading}>COURSE DATA</Text>
        {founderTools ? <Button label="Course quality" tone="ghost" onPress={() => router.push('/course')} /> : null}
        <Card>
          <Muted>Auburn and High Cedars are both on this phone.</Muted>
          {process.env.EXPO_PUBLIC_FOUNDER_TOOLS === '1' ? <Muted>{AERIAL_CREDIT}</Muted> : null}
          <Muted>Illustrations and 2023 aerials can differ from current conditions. Sample numbers are labeled Sample.</Muted>
          <Muted>{AI_ATTRIBUTION}</Muted>
          <Muted>{dbStatus}</Muted>
          {founderTools ? <Muted>{`${displayName}. Caddie ${caddieName}, ${personalityLabel}.`}</Muted> : <Muted>Public shell.</Muted>}
        </Card>
        {founderTools ? <Button label="Founder verification" tone="ghost" onPress={() => router.push('/founder')} /> : null}
        <Text accessibilityRole="header" style={styles.heading}>ROUND RESET</Text>
        {armed ? <>
          <Text accessibilityRole="alert" style={styles.warning}>
            Clear current scores, putts, penalties and marked shots? Saved rounds and wedge carries stay.
          </Text>
          <Button label="Cancel" tone="ghost" onPress={() => setArmed(false)} />
        </> : null}
        <Button
          label={armed ? 'Clear scores' : 'New round'}
          tone={armed ? 'red' : 'ghost'}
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
      </ScrollView>
      <AppTabs current="more" onReselect={() => {
        setArmed(false);
        scroll.current?.scrollTo({ y: 0, animated: false });
      }} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  // Keep the global Ask control above the scrolling links.
  header: { minHeight: 88, paddingLeft: 16, paddingRight: 106, justifyContent: 'center' },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 28, gap: 12 },
  heading: { color: colors.muted, fontFamily: font.family, fontSize: 13, fontWeight: '800', letterSpacing: 0.8, marginTop: 4 },
  warning: { color: colors.navy, fontFamily: font.family, fontSize: 17, lineHeight: 24 },
});
