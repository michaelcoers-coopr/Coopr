import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { createElement } from 'react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { independentlyMeasuredCount } from '@coopr/engine';
import { LocalStoreProvider, useLocalStore } from '../src/local-store';
import { resetDeviceForTests } from '../src/device-store';
import { ROUND_KEY } from '../src/round-save';
vi.mock('../src/founder-flag', () => ({ FOUNDER_TOOLS_ENABLED: false }));
let store: ReturnType<typeof useLocalStore>;
let renderer: ReactTestRenderer;
let values: Map<string, string>;
function Capture() { store = useLocalStore(); return null; }
async function mount() {
  await act(async () => { renderer = create(createElement(LocalStoreProvider, null, createElement(Capture))); });
}
beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubEnv('EXPO_PUBLIC_FOUNDER_TOOLS', '0'); values = new Map();
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } });
  resetDeviceForTests(); await mount();
});
afterEach(async () => { await act(async () => renderer.unmount()); resetDeviceForTests(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
it('persists voice tags and measured swing evidence without adding fields to the tag schema', async () => {
  for (const sample of [
    { carry: null, swingMode: 'unknown' as const },
    { carry: 140, swingMode: 'full' as const },
    { carry: 140, swingMode: 'unknown' as const },
  ]) {
    await act(async () => { store.tagShot({ hole: 1, clubId: '7i', clubLabel: '7 iron', result: 'fairway', shownYards: 140, carry: sample.carry, total: null, swingMode: sample.swingMode }); });
    expect(store.roundSaveFailed).toBe(false);
  }
  const saved = JSON.parse(values.get(ROUND_KEY)!);
  expect(saved.tagged).toHaveLength(3);
  expect(saved.tagged.every((tag: Record<string, unknown>) => !Object.hasOwn(tag, 'swingMode'))).toBe(true);
  expect(saved.localShots.map((shot: { swingMode: string }) => shot.swingMode)).toEqual(['full', 'unknown']);
  await act(async () => renderer.unmount()); resetDeviceForTests(); await mount();
  expect(store.tagged).toHaveLength(3);
  expect(store.tagged[0]!.carry).toBeNull(); expect(store.tagged[0]!.total).toBeNull();
  expect(independentlyMeasuredCount(store.profiles.find(profile => profile.swingMode === 'full')!)).toBe(1);
  expect(independentlyMeasuredCount(store.profiles.find(profile => profile.swingMode === 'unknown')!)).toBe(0);
});
