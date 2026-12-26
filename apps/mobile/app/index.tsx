import { useState, useEffect } from 'react';
import { Text, View, ScrollView } from 'react-native';
import { Redirect, Stack, router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AppTabs } from '../src/home/tabs';
import { useLocalStore } from '../src/local-store';
import { homeRounds } from '../src/home/rounds';
import { FittedCover, auburnRender } from '../src/auburn-renders';
import { Action, Courses, s } from '../src/clubhouse';
import { useSnapshot, prepareBag } from '../src/golf';
let cold = true;
export default function Home() {
  const snap = useSnapshot(),
    store = useLocalStore();
  const { home } = useLocalSearchParams<{ home?: string }>();
  const [launch] = useState(cold && !home);
  const [choosing, setChoosing] = useState(false);
  const rounds = homeRounds(snap);
  const current = rounds.find((r) => r.courseId === snap.settings.lastCourse) ?? rounds[0];
  useEffect(() => {
    cold = false;
    if (store.onboarded && !store.founderTools && !store.clubs.length) prepareBag(4);
  }, []);
  if (launch && current) return <Redirect href={current.route} />;
  if (!store.onboarded && !store.founderTools && !current) return <Redirect href="/onboard" />;
  return (
    <SafeAreaView edges={['top']} style={s.page}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={[s.pad, choosing && { gap: 6, paddingVertical: 8 }]}>
        {!choosing && <Text style={s.label}>C O O P R / GOLF</Text>}
        <View style={s.row}>
          <Text style={[s.title, { flex: 1 }]}>
            {choosing
              ? 'Pick a course'
              : current
                ? 'Back on course'
                : store.displayName
                  ? 'Ready, ' + store.displayName.split(' ')[0] + '?'
                  : 'Ready to play?'}
          </Text>
          {choosing && <Action title="Back" onPress={() => setChoosing(false)} />}
        </View>
        {choosing ? (
          <View style={{ flexGrow: 1 }} />
        ) : (
          <View style={{ flex: 1, minHeight: 90, overflow: 'hidden', borderRadius: 24 }}>
            <FittedCover source={auburnRender(1)} label="Auburn illustration" />
          </View>
        )}
        {choosing ? (
          <>
            <Courses />
          </>
        ) : (
          <>
            {current ? (
              <>
                <Action
                  bright
                  title={'Resume hole ' + current.hole + ' at ' + current.name}
                  onPress={() => router.replace(current.route)}
                />
                <Action title="Other courses" onPress={() => setChoosing(true)} />
              </>
            ) : (
              <>
                <Text style={s.body}>Your clubs. A call on every tee.</Text>
                <Action title="Play" bright onPress={() => setChoosing(true)} />
              </>
            )}
          </>
        )}
      </ScrollView>
      <AppTabs current="play" onReselect={() => setChoosing(false)} />
    </SafeAreaView>
  );
}
