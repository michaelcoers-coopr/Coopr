import { createElement, useEffect } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readDevice, resetDeviceForTests } from '../src/device-store';
import { clearHighCedarsOpen, saveHighCedarsOpen } from '../src/cedars-round';
import { useRoundPolicy } from '../src/round-policy';

const navigation = vi.hoisted(() => ({ focused: true }));
vi.mock('expo-router', () => ({ useFocusEffect: (effect: () => void | (() => void)) => useEffect(() => navigation.focused ? effect() : undefined, [effect, navigation.focused]) }));
vi.mock('react-native', () => ({ Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View', StyleSheet: { create: (s: unknown) => s } }));
vi.mock('../src/local-store', () => ({ useLocalStore: () => ({ currentHole: 1, holes: Array(18).fill(null), setAdvicePolicy: () => undefined }) }));
let tree: ReactTestRenderer | undefined;
let enabled = true;
function Route() { return useRoundPolicy('high-cedars', enabled).dialog; }
const modalVisible = () => tree!.root.findByType('Modal' as never).props.visible;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v) });
  resetDeviceForTests(); navigation.focused = true; enabled = true;
});
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; resetDeviceForTests(); vi.unstubAllGlobals(); });

it('does not let a retained blurred route reopen policy when the foreground round finishes', async () => {
  saveHighCedarsOpen({ id: 'r', hole: 18, tee: 'white', strokes: Array(18).fill(null), advicePolicy: { mode: 'devices_prohibited', competitive: true, confirmed: true } });
  await act(async () => { tree = create(createElement(Route)); });
  expect(modalVisible()).toBe(false);
  navigation.focused = false;
  await act(async () => tree!.update(createElement(Route)));
  await act(async () => clearHighCedarsOpen());
  expect(modalVisible()).toBe(false);
  expect(readDevice().highCedarsOpen).toBeNull();
  navigation.focused = true;
  await act(async () => tree!.update(createElement(Route)));
  expect(modalVisible()).toBe(true);
});

it('suppresses prompts during finishing and rejects a stale choice after blur', async () => {
  await act(async () => { tree = create(createElement(Route)); });
  const choose = tree!.root.findAllByType('Pressable' as never).find(node => node.props.accessibilityLabel === 'Practice · full caddie')!.props.onPress;
  enabled = false;
  await act(async () => tree!.update(createElement(Route)));
  expect(modalVisible()).toBe(false);
  await act(async () => choose());
  expect(readDevice().highCedarsOpen).toBeNull();
  enabled = true; navigation.focused = false;
  await act(async () => tree!.update(createElement(Route)));
  await act(async () => choose());
  expect(readDevice().highCedarsOpen).toBeNull();
  expect(modalVisible()).toBe(false);
});
