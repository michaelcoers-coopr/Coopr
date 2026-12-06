import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import TerrainViewer from '../src/terrain/viewer';
import type { TerrainData, TerrainEntry } from '../src/terrain/types';

const state = vi.hoisted(() => ({ created: 0, disposed: 0, submit: true,
  download: async (): Promise<{ localUri: string }> => ({ localUri: 'file:///fixture.jpg' }) }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' }, Pressable: 'Pressable', Text: 'Text', View: 'View', ScrollView: 'ScrollView',
  useWindowDimensions: () => ({ height: 568, width: 320 }), StyleSheet: { create: (x: unknown) => x, absoluteFill: {} } }));
vi.mock('expo-asset', () => ({ Asset: { fromModule: () => ({ downloadAsync: () => state.download() }) } }));
vi.mock('expo-gl', () => ({ GLView: 'GLView' }));
vi.mock('../src/terrain/renderer', () => ({ createTerrainRenderer: () => {
  state.created++; return { draw: () => state.submit, dispose: () => { state.disposed++; } };
} }));
const data: TerrainData = { courseId: 'auburn', hole: 1, grid: { nx: 2, ny: 2, dx: 3, dy: 3, originM: 50 },
  heightsCm: [100, 100, 100, 100], valid: [1, 1, 1, 1], textureSize: [8, 8], manifestSha256: 'a'.repeat(64),
  textureSha256: 'b'.repeat(64), attribution: 'Fixture', verticalDatum: 'Fixture', limitations: ['Fixture'] };
let tree: ReactTestRenderer | undefined;
let entry: TerrainEntry;
let frames: Map<number, FrameRequestCallback>;
let sequence: number;
const mount = async () => act(async () => { tree = create(createElement(TerrainViewer, { entry })); });
const context = () => tree!.root.findByType('GLView' as never).props.onContextCreate as (gl: unknown) => void;
const alerts = () => tree!.root.findAllByType('Text' as never).filter(node => node.props.accessibilityRole === 'alert');
async function paint() { await act(async () => { for (const [id, callback] of [...frames]) { frames.delete(id); callback(0); } }); }
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers(); state.created = state.disposed = sequence = 0; state.submit = true; frames = new Map();
  state.download = async () => ({ localUri: 'file:///fixture.jpg' });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++sequence, callback); return sequence; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  entry = { courseId: 'auburn', hole: 1, manifestSha256: 'a'.repeat(64), load: async () => ({ data, texture: 1 }) };
});
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });
it('disposes a ready renderer and cancels drawing on close', async () => {
  await mount(); await act(async () => context()({})); await paint(); expect(state.created).toBe(1);
  expect(tree!.root.findAllByType('Pressable' as never).every(node => !node.props.disabled)).toBe(true);
  await act(async () => tree!.unmount()); tree = undefined;
  expect(state.disposed).toBe(1); expect(frames.size).toBe(0);
});
it('ignores late module completion after close', async () => {
  let resolve!: (module: { data: TerrainData; texture: number }) => void; let downloads = 0;
  entry.load = () => new Promise(done => { resolve = done; });
  state.download = async () => { downloads++; return { localUri: 'file:///fixture.jpg' }; };
  await mount(); await act(async () => tree!.unmount()); tree = undefined;
  await act(async () => resolve({ data, texture: 1 })); expect(downloads).toBe(0); expect(state.created).toBe(0);
});
it('ignores late asset completion and a retained context callback after close', async () => {
  let resolve!: (asset: { localUri: string }) => void;
  state.download = () => new Promise(done => { resolve = done; });
  await mount(); await act(async () => tree!.unmount()); tree = undefined;
  await act(async () => resolve({ localUri: 'file:///fixture.jpg' })); expect(state.created).toBe(0);
  state.download = async () => ({ localUri: 'file:///fixture.jpg' }); await mount(); const stale = context();
  await act(async () => tree!.unmount()); tree = undefined; await act(async () => stale({})); expect(state.created).toBe(0);
});
it('keeps the watchdog until an actual frame is submitted', async () => {
  state.submit = false; await mount(); await act(async () => context()({})); await paint();
  expect(tree!.root.findAllByType('Pressable' as never).every(node => node.props.disabled)).toBe(true);
  await act(async () => vi.advanceTimersByTime(10001)); expect(alerts()).toHaveLength(1); expect(state.disposed).toBe(1);
});
it('rejects a late graphics context after the loading watchdog showed fallback', async () => {
  await mount(); const stale = context(); await act(async () => vi.advanceTimersByTime(10001)); expect(alerts()).toHaveLength(1);
  await act(async () => stale({})); await paint(); expect(state.created).toBe(0);
});
