import { type ComponentRef, useRef, useState } from 'react';
import { Stack, router } from 'expo-router';
import { AccessibilityInfo, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '@coopr/tokens';
import { useLocalStore } from '../src/local-store';
import { handicapHint, NAME_LIMIT, type ProfileDraft, speedHint, validateProfile } from '../src/onboarding';
import { Button } from '../src/ui';

// On iPhone the decimal pad has no Return key. This layout includes a minus sign and Next / Done.
const numeric = Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'decimal-pad';
const fields = [
  { key: 'name', label: 'Name', hint: `Up to ${NAME_LIMIT} characters`, keyboard: 'default' },
  { key: 'handicap', label: 'Handicap', hint: `Your entry · ${handicapHint}`, keyboard: Platform.OS === 'ios' ? numeric : 'default' },
  { key: 'driverSpeed', label: 'Driver speed', hint: speedHint, keyboard: numeric },
] as const;

const empty = { name: '', handicap: '', driverSpeed: '' };

export default function OnboardScreen() {
  const { finishOnboarding } = useLocalStore();
  const [draft, setDraft] = useState<ProfileDraft>(empty);
  const [error, setError] = useState<{ field: keyof ProfileDraft; message: string } | null>(null);
  const [guide, setGuide] = useState(false);
  const inputs = useRef<Partial<Record<keyof ProfileDraft, ComponentRef<typeof TextInput> | null>>>({});

  const validate = (field?: keyof ProfileDraft) => {
    const result = validateProfile(field ? { ...empty, [field]: draft[field] } : draft);
    if ('entry' in result) return result.entry;
    setError(result);
    inputs.current[result.field]?.focus();
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(result.message);
    return null;
  };
  const finish = (save: boolean) => {
    const entry = save ? validate() : { name: '', handicap: null, driverSpeed: null };
    if (!entry) return;
    finishOnboarding(entry);
    router.replace('/');
  };

  return (
    <SafeAreaView style={styles.screen}>
      <Stack.Screen options={{ headerShown: false, title: 'Start' }} />
      <ScrollView
        contentContainerStyle={styles.content}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.brand}>COOPR</Text>
            <View style={styles.rule} />
          </View>
          <Button label="Skip" tone="ghost" onPress={() => finish(false)} />
        </View>
        <Text accessibilityRole="header" style={styles.title}>Before you tee off</Text>
        <Text style={styles.body}>All fields are optional. Save keeps your entries on this phone. Skip discards them.</Text>
        <View style={styles.guide}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Get your first club pick"
            accessibilityState={{ expanded: guide }}
            onPress={() => setGuide((open) => !open)}
            style={styles.toggle}
          >
            <Text style={styles.guideTitle}>Get your first club pick</Text>
            <Text style={styles.symbol}>{guide ? '−' : '+'}</Text>
          </Pressable>
          {guide && (
            <View style={styles.instructions}>
              <Text style={styles.body}>1. Pick a course and choose “Practice · full caddie”.</Text>
              <Text style={styles.body}>2. Tap COOPR Caddie and enter the yards from your ball to your target.</Text>
              <Text style={styles.body}>3. Tap “Log a measured carry”. Save a club and its yards to first landing, excluding roll. One carry close to your target can give you a tentative pick.</Text>
              <Text style={styles.body}>Follow the event rules. “Competition · distance only” hides club advice. If distance devices are banned, select “Committee prohibits distance devices”. Restrictions last for the round.</Text>
            </View>
          )}
        </View>
        {fields.map(({ key, label, hint, keyboard }, index) => {
          const next = fields[index + 1];
          const issue = error?.field === key ? error.message : null;
          return (
            <View key={key} style={styles.field}>
              <View style={styles.heading}>
                <Text style={styles.label}>{label}</Text>
                <Text style={styles.hint}>{hint}</Text>
              </View>
              <TextInput
                ref={(input) => { inputs.current[key] = input; }}
                value={draft[key]}
                onChangeText={(text) => {
                  setDraft((current) => ({ ...current, [key]: text }));
                  if (issue) setError(null);
                }}
                accessibilityLabel={`${label}, your entry`}
                accessibilityHint={issue ?? `Optional. ${hint}.`}
                keyboardType={keyboard}
                returnKeyType={next ? 'next' : 'done'}
                submitBehavior="submit"
                onSubmitEditing={() => {
                  if (!validate(key)) return;
                  if (next) inputs.current[next.key]?.focus();
                  else inputs.current[key]?.blur();
                }}
                autoCorrect={false}
                autoCapitalize={key === 'name' ? 'words' : 'none'}
                placeholder="Optional"
                placeholderTextColor={colors.muted}
                style={[styles.input, issue && styles.invalid]}
              />
              {issue && (
                <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{issue}</Text>
              )}
            </View>
          );
        })}
        <Button label="Save" onPress={() => finish(true)} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 36, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  brand: { color: colors.navy, fontSize: 21, letterSpacing: 1, fontWeight: '900' },
  rule: { backgroundColor: colors.red, height: 3, width: 68, marginTop: 5 },
  title: { color: colors.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.7 },
  body: { color: colors.muted, fontSize: 16 },
  guide: { borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  toggle: { minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8, gap: 10 },
  guideTitle: { flex: 1, color: colors.navy, fontSize: 17, fontWeight: '800' },
  symbol: { color: colors.navy, fontSize: 24 },
  instructions: { paddingHorizontal: 14, paddingBottom: 16, gap: 10 },
  field: { gap: 6 },
  heading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 8, rowGap: 4 },
  label: { color: colors.text, fontSize: 18, fontWeight: '800' },
  hint: { color: colors.muted, fontSize: 15 },
  input: {
    minHeight: 56,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.navy,
    backgroundColor: colors.white,
    color: colors.text,
    fontSize: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  invalid: { borderColor: colors.red },
  error: { color: colors.red, fontSize: 16, fontWeight: '700' },
});
