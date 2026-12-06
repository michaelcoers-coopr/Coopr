import { createElement, useEffect } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TerrainEntry, type TerrainEntryProps } from '../src/terrain/entry';
import { readDevice, resetDeviceForTests } from '../src/device-store';
import { saveAuburnOpen } from '../src/auburn-round';
import { saveHighCedarsOpen } from '../src/cedars-round';

const state = vi.hoisted(() => ({ focused: true, appListener: (_state: string) => {} }));
vi.mock('expo-router', () => ({ useFocusEffect: (effect: () => void | (() => void)) => useEffect(() => state.focused ? effect() : undefined, [effect, state.focused]) }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock('react-native', () => ({ Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View', StyleSheet: { create: (x: unknown) => x },
  AppState: { currentState: 'active', addEventListener: (_event: string, listener: (s: string) => void) => { state.appListener = listener; return { remove: () => {} }; } } }));
vi.mock('../src/local-store', () => ({ useLocalStore: () => ({ sharedRound: undefined }) }));
vi.mock('../src/terrain/viewer', () => ({ default: () => createElement('TerrainViewer') }));
let tree: ReactTestRenderer | undefined;
let props: TerrainEntryProps;
const openRound = { id: 'round', hole: 1, tee: 'white' as const, strokes: [4, ...Array(17).fill(null)], advicePolicy: { mode: 'practice' as const, confirmed: true, competitive: false } };
const buttons = () => tree!.root.findAllByType('Pressable' as never);
const press = async (label: string) => act(async () => buttons().find(n => n.props.accessibilityLabel === label)!.props.onPress());
const visible = () => tree!.root.findAllByType('Modal' as never).length > 0;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v) });
  vi.stubEnv('EXPO_PUBLIC_FOUNDER_TOOLS', '1');
  resetDeviceForTests(); state.focused = true;
  props = { courseId: 'auburn', hole: 1, roundKey: 'round', mode: 'practice' };
  saveAuburnOpen(openRound);
});
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; resetDeviceForTests(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const mount = async () => act(async () => { tree = create(createElement(TerrainEntry, props)); });
const update = async () => act(async () => tree!.update(createElement(TerrainEntry, props)));
it('opens and closes without changing the round, and closes when another course becomes restricted', async () => {
  await mount(); const before = JSON.stringify(readDevice());
  await press('Open terrain preview'); expect(visible()).toBe(true);
  await press('Close terrain'); expect(visible()).toBe(false);
  expect(JSON.stringify(readDevice())).toBe(before);
  await press('Open terrain preview');
  await act(async () => saveHighCedarsOpen({ ...openRound, advicePolicy: { mode: 'distance_only', confirmed: true, competitive: true } }));
  expect(visible()).toBe(false); expect(buttons()).toHaveLength(0);
  expect(readDevice().auburnOpen?.strokes[0]).toBe(4);
});
it('does not carry an open viewer across holes, round identities, blur or background', async () => {
  await mount(); await press('Open terrain preview');
  props = { ...props, hole: 2 }; await update(); expect(visible()).toBe(false);
  props = { ...props, hole: 1 }; await update(); expect(visible()).toBe(false);
  await press('Open terrain preview'); props = { ...props, roundKey: 'other' }; await update(); expect(visible()).toBe(false);
  await press('Open terrain preview'); state.focused = false; await update(); expect(visible()).toBe(false);
  state.focused = true; await update(); expect(visible()).toBe(false);
  await press('Open terrain preview'); await act(async () => state.appListener('background')); expect(visible()).toBe(false);
  await act(async () => state.appListener('active')); expect(visible()).toBe(false);
});
it('excludes public builds and rejects a stale open handler after route restrictions or blur', async () => {
  await mount(); const staleOpen = buttons()[0]!.props.onPress;
  props = { ...props, mode: 'devices_prohibited' }; await update();
  await act(async () => staleOpen()); expect(visible()).toBe(false);
  props = { ...props, mode: 'practice' }; state.focused = false; await update();
  await act(async () => staleOpen()); expect(visible()).toBe(false);
  state.focused = true; vi.stubEnv('EXPO_PUBLIC_FOUNDER_TOOLS', '0'); await update(); expect(buttons()).toHaveLength(0);
});
