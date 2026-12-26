import { Component, Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { adviceMode } from '@coopr/engine';
import { useActiveAdvicePolicy } from '../round-policy';
import { courseFixturesEnabled } from '../imagery/access';
import { TERRAIN_ENTRIES } from './registry';
import { terrainEligible } from './model';

const Viewer = lazy(() => import('./viewer'));
export interface TerrainEntryProps { courseId: string; hole: number; roundKey: string; mode: string }

export function TerrainEntry({ courseId, hole, roundKey, mode }: TerrainEntryProps) {
  const policy = useActiveAdvicePolicy();
  const insets = useSafeAreaInsets();
  const [focused, setFocused] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  const [requested, setRequested] = useState<string | null>(null);
  const active = useRef(false);
  const entry = TERRAIN_ENTRIES.find(e => e.courseId === courseId && e.hole === hole);
  const eligible = terrainEligible(courseFixturesEnabled(), !!entry, mode, adviceMode(policy));
  const identity = `${courseId}:${hole}:${roundKey}`;
  active.current = eligible && focused && foreground;
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => { active.current = false; setFocused(false); setRequested(null); };
  }, []));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      const on = state === 'active';
      if (!on) { active.current = false; setRequested(null); }
      setForeground(on);
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => { setRequested(null); }, [identity, eligible]);
  const close = () => setRequested(null);
  // Hide synchronously on a policy/identity change; effects alone would permit a stale frame.
  const visible = active.current && requested === identity;
  if (!eligible || !entry) return null;
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel="Open terrain preview" style={styles.button}
      onPress={() => { if (active.current) setRequested(identity); }}>
      <Text style={styles.buttonText}>3D terrain</Text>
    </Pressable>
    {visible && <Modal visible animationType="none" onRequestClose={close} presentationStyle="fullScreen">
      <View style={[styles.page, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 8) }]}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}><Text style={styles.title}>Terrain · Hole {hole}</Text><Text style={styles.text}>Internal practice preview</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close terrain" onPress={close} style={styles.button}><Text style={styles.buttonText}>Close</Text></Pressable>
        </View>
        <TerrainBoundary key={identity}>
          <Suspense fallback={<Text style={styles.message} accessibilityRole="status">Loading terrain…</Text>}>
            <Viewer entry={entry} />
          </Suspense>
        </TerrainBoundary>
      </View>
    </Modal>}
  </>;
}
class TerrainBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <TerrainUnavailable /> : this.props.children; }
}
export function TerrainUnavailable() {
  return <View style={styles.message}><Text accessibilityRole="alert" style={styles.text}>Terrain is unavailable. Close this preview to return to your hole. Your round is unchanged.</Text></View>;
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#0B1F3A' }, header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  title: { color: '#FFF', fontSize: 22, fontWeight: '800' }, text: { color: '#FFF', fontSize: 16, lineHeight: 22 },
  button: { minWidth: 56, minHeight: 56, borderRadius: 16, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#D3F57A' },
  buttonText: { color: '#0B1F3A', fontSize: 16, fontWeight: '700' }, message: { padding: 24, color: '#FFF', fontSize: 16 },
});
