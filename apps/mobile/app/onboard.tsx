import { type ComponentRef, useRef, useState } from 'react';
import { Stack, router } from 'expo-router';
import { AccessibilityInfo, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '@coopr/tokens';
import { useLocalStore } from '../src/local-store';
import { handicapHint, NAME_LIMIT, type ProfileDraft, speedHint, validateProfile } from '../src/onboarding';
import { Button, Muted, Title } from '../src/ui';

const fields = [
  { key: 'name', label: 'Name', hint: `Your entry, up to ${NAME_LIMIT} characters.`, keyboard: 'default' },
  // Keep a minus sign available even on numeric keyboards that omit it.
  { key: 'handicap', label: 'Handicap', hint: handicapHint, keyboard: Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default' },
  { key: 'driverSpeed', label: 'Driver speed', hint: speedHint, keyboard: 'decimal-pad' },
] as const;

export default function OnboardScreen() {
  const { finishOnboarding } = useLocalStore();
  const [draft, setDraft] = useState<ProfileDraft>({ name: '', handicap: '', driverSpeed: '' });
  const [error, setError] = useState<{ field: keyof ProfileDraft; message: string } | null>(null);
  const inputs = useRef<Partial<Record<keyof ProfileDraft, ComponentRef<typeof TextInput> | null>>>({});

  const finish = (save: boolean) => {
    const result = save ? validateProfile(draft) : { entry: { name: '', handicap: null, driverSpeed: null } };
    if ('field' in result) {
      setError(result);
      inputs.current[result.field]?.focus();
      if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(result.message);
      return;
    }
    finishOnboarding(result.entry);
    router.replace('/');
  };

  return (
    <SafeAreaView style={styles.screen}>
      <Stack.Screen options={{ headerShown: false, title: 'Start' }} />
      <ScrollView contentContainerStyle={styles.content} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
        <Title>Before you tee off</Title>
        <Muted>Every field is optional. Save keeps your entries on this phone. Skip continues without saving them.</Muted>
        {fields.map(({ key, label, hint, keyboard }) => (
          <View key={key} style={styles.field}>
            <Text style={styles.label}>{label}</Text>
            <Muted>{hint}</Muted>
            <TextInput
              ref={(input) => { inputs.current[key] = input; }}
              value={draft[key]}
              onChangeText={(text) => {
                setDraft(current => ({ ...current, [key]: text }));
                if (error?.field === key) setError(null);
              }}
              accessibilityLabel={`${label}, your entry`}
              accessibilityHint={error?.field === key ? error.message : `Optional. ${hint}`}
              keyboardType={keyboard}
              placeholder={key === 'driverSpeed' ? 'Miles per hour, optional' : 'Optional'}
              placeholderTextColor={colors.muted}
              style={[styles.input, error?.field === key && styles.invalid]}
            />
            {error?.field === key ? (
              <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{error.message}</Text>
            ) : null}
          </View>
        ))}
        <Button label="Save" onPress={() => finish(true)} />
        <Button label="Skip" tone="ghost" onPress={() => finish(false)} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingBottom: 36, gap: 14 },
  field: { gap: 6 },
  label: { color: colors.text, fontSize: 18, fontWeight: '800' },
  input: {
    minHeight: 56,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.navy,
    backgroundColor: colors.white,
    color: colors.text,
    fontSize: 18,
    paddingHorizontal: 14,
  },
  invalid: { borderColor: colors.red },
  error: { color: colors.red, fontSize: 16, fontWeight: '700' },
});
