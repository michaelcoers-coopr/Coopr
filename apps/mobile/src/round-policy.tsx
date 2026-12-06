import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { adviceMode, PRACTICE_POLICY, RESTRICTED_POLICY, stricterAdvicePolicy, type RoundAdvicePolicy } from '@coopr/engine';
import { readDevice, subscribeDevice, tryUpdateDevice, deviceSaveFailed } from './device-store';
import { useLocalStore } from './local-store';
import { nextRoundRevision } from './round-revision';

/** Utility/home advice must not become an escape from a currently restricted round. */
export function activeAdvicePolicy(): RoundAdvicePolicy {
  const s = readDevice();
  const opens = [s.auburnOpen, s.highCedarsOpen, ...Object.values(s.courseOpen ?? {})].filter(Boolean);
  return opens.reduce<RoundAdvicePolicy>((p, open) => stricterAdvicePolicy(p, open?.advicePolicy ?? RESTRICTED_POLICY)!, PRACTICE_POLICY);
}

export function useActiveAdvicePolicy(): RoundAdvicePolicy {
  const [, refresh] = useState(0);
  const store = useLocalStore();
  useEffect(() => subscribeDevice(() => refresh(n => n + 1)), []);
  return stricterAdvicePolicy(activeAdvicePolicy(), store.sharedRound?.advicePolicy)!;
}

export function useRoundPolicy(courseId: string, enabled = true) {
  const [focused, setFocused] = useState(false);
  const active = useRef(false);
  active.current = focused && enabled;
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => { active.current = false; setFocused(false); };
  }, []));
  const activePolicy = useActiveAdvicePolicy();
  const store = useLocalStore();
  const [, refresh] = useState(0);
  const [requested, setRequested] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => subscribeDevice(() => refresh(n => n + 1)), []);
  const snap = readDevice();
  const saved = courseId === 'auburn' ? snap.auburnOpen : courseId === 'high-cedars' ? snap.highCedarsOpen : snap.courseOpen?.[courseId];
  const shared = courseId === 'high-cedars' && (!snap.highCedarsOpen?.id || !store.sharedRound?.id || snap.highCedarsOpen.id === store.sharedRound.id) ? store.sharedRound?.advicePolicy : undefined;
  const stored = stricterAdvicePolicy(saved?.advicePolicy, shared);
  const policy = stricterAdvicePolicy(stored ?? RESTRICTED_POLICY, activePolicy)!;
  const mode = adviceMode(policy);
  const choose = (next: RoundAdvicePolicy) => {
    if (!active.current) return;
    const chosen = stricterAdvicePolicy(stored, next)!;
    const ok = tryUpdateDevice(current => {
      const strokes = Array.from({ length: 18 }, () => null);
      if (courseId === 'auburn') return { ...current, auburnOpen: { hole: 1, tee: 'white', strokes, ...current.auburnOpen, advicePolicy: chosen } };
      if (courseId === 'high-cedars') return { ...current, highCedarsOpen: {
        hole: store.currentHole, tee: 'white', strokes: [...store.holes], id: store.sharedRound?.id ?? `high-cedars-${Date.now()}`,
        ...current.highCedarsOpen, advicePolicy: chosen, revision: nextRoundRevision(current.highCedarsOpen?.revision, store.sharedRound?.revision),
      } };
      return { ...current, courseOpen: { ...current.courseOpen, [courseId]: { hole: 1, strokes, ...current.courseOpen?.[courseId], advicePolicy: chosen } } };
    });
    if (courseId === 'high-cedars') store.setAdvicePolicy(chosen);
    setFailed(!ok || deviceSaveFailed());
    if (ok) setRequested(false);
  };
  const dialog = (
    <Modal visible={focused && enabled && (!stored || requested || failed)} transparent animationType="none" onRequestClose={() => { if (stored && !failed) setRequested(false); }}>
      <View style={styles.scrim}>
        <ScrollView style={styles.sheet} contentContainerStyle={styles.body}>
          <Text style={styles.title}>Advice for this round</Text>
          <Text style={styles.text}>Confirm the applicable rules. A committee may prohibit distance devices. Restrictions stay on until this round ends.</Text>
          {(!stored || mode === 'practice') && <Choice label="Practice · full caddie" onPress={() => choose(PRACTICE_POLICY)} />}
          {(!stored || mode !== 'devices_prohibited') && <Choice label="Competition · distance only" onPress={() => choose({ mode: 'distance_only', competitive: true, confirmed: true })} />}
          <Choice label="Committee prohibits distance devices" onPress={() => choose({ mode: 'devices_prohibited', competitive: true, confirmed: true })} />
          {failed && <Text accessibilityRole="alert" style={styles.text}>The choice could not be saved. Select it again to retry before leaving.</Text>}
          {stored && !failed && <Choice label="Keep current mode" onPress={() => setRequested(false)} />}
        </ScrollView>
      </View>
    </Modal>
  );
  return { policy, mode, dialog, open: () => setRequested(true) };
}
function Choice({ label, onPress }: { label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.button}><Text style={styles.text}>{label}</Text></Pressable>;
}
const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: '#000B', justifyContent: 'center', padding: 12 },
  sheet: { maxHeight: '90%', flexGrow: 0, backgroundColor: '#0B1F3A', borderRadius: 18 },
  body: { padding: 16, gap: 12 }, title: { color: '#FFFFFF', fontSize: 22, fontWeight: '800' },
  text: { color: '#FFFFFF', fontSize: 16, lineHeight: 22 },
  button: { minHeight: 56, minWidth: 56, padding: 12, justifyContent: 'center', borderColor: '#FFFFFF', borderWidth: 1, borderRadius: 12 },
});
