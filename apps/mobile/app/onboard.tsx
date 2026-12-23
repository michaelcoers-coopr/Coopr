import { useState } from 'react';
import { Stack, Redirect } from 'expo-router';
import { Text, ScrollView, TextInput, View, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { ranges } from '@coopr/engine';
import { Action, Courses, s } from '../src/clubhouse';
import { useLocalStore } from '../src/local-store';
import { prepareBag } from '../src/golf';
import { FittedCover, auburnRender } from '../src/auburn-renders';
export default function Welcome() {
  const store = useLocalStore();
  const [step, show] = useState(1),
    [name, setName] = useState(''),
    [failed, fail] = useState(false);
  if (store.founderTools) return <Redirect href="/" />;
  function choose(i: number) {
    if (!prepareBag(i)) {
      fail(true);
      return;
    }
    store.finishOnboarding({ name, handicap: null, driverSpeed: null });
    show(3);
  }
  return (
    <SafeAreaView style={s.page}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.pad}>
          <Text style={s.label}>C O O P R / {step} of 3</Text>
          {step === 1 ? (
            <>
              <Text style={s.title}>Your pocket caddie.</Text>
              <Text style={s.body}>Get a club pick on every hole and keep score as you play.</Text>
              <View style={{ flex: 1, minHeight: 74, overflow: 'hidden', borderRadius: 22 }}>
                <FittedCover source={auburnRender(1)} label="Auburn illustration" />
              </View>
              <TextInput
                style={s.input}
                accessibilityLabel="First name"
                value={name}
                maxLength={30}
                onChangeText={(v) => setName(v.replace(/[\x00-\x1f\x7f]/g, ''))}
                placeholder="First name (optional)"
                placeholderTextColor="#C8D8E8"
                returnKeyType="next"
                onSubmitEditing={() => show(2)}
              />
              <Action title="Next" bright onPress={() => show(2)} />
            </>
          ) : step === 2 ? (
            <>
              <Text style={s.title}>How far do you hit your driver?</Text>
              <Text style={s.body}>Total yards, including roll. We’ll estimate your first bag.</Text>
              <View style={{ flexGrow: 1, justifyContent: 'flex-end', gap: 8 }}>
                {ranges.map((r, i) => (
                  <Action key={r} title={r} bright={i === 4} onPress={() => choose(i)} />
                ))}
              </View>
              {failed && <Text style={s.body}>Couldn’t save. Try again.</Text>}
            </>
          ) : (
            <>
              <Text style={s.title}>Pick a course</Text>
              <Text style={s.body}>Your bag is ready. Change any estimated distance in Bag.</Text>
              <View style={{ flexGrow: 1 }} />
              <Courses />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
