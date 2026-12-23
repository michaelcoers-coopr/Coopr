import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { createElement } from 'react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { mergePlayingIntoBag } from '../src/device/snapshot';
import { restoreBag, LocalStoreProvider, useLocalStore } from '../src/local-store';
import { resetDeviceForTests, retryDeviceSave, replaceScanBag } from '../src/device-store';
import { ROUND_KEY, type RoundSave } from '../src/round-save';
const h = vi.hoisted(() => ({ hold: false, releases: [] as Array<(result: boolean) => void> }));
vi.mock('../src/round-save-io', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/round-save-io')>();
  return { ...real, writeRound: async (save: RoundSave) => {
    if (h.hold) return new Promise<boolean>((resolve) => { h.releases.push(resolve); });
    return real.writeRound(save);
  } };
});
let store: ReturnType<typeof useLocalStore>;
let renderer: ReactTestRenderer;
let values: Map<string, string>;
let fail = false;
function Capture() { store = useLocalStore(); return null; }
beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  values = new Map(); fail = false; h.hold = false; h.releases = [];
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { if (fail && key === ROUND_KEY) throw Error('write refused'); values.set(key, value); } });
  resetDeviceForTests();
  await act(async () => { renderer = create(createElement(LocalStoreProvider, null, createElement(Capture))); });
});
afterEach(async () => { await act(async () => renderer.unmount()); resetDeviceForTests(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe('legacy save feedback and retry', () => {
  it('settles the initial autosave without leaving navigation protection stuck on', () => {
    expect(store.roundSavePending).toBe(false);
    expect(store.roundSaveFailed).toBe(false);
  });
  it('does not invalidate a pending round retry when an unchanged empty bag notifies', async () => {
    h.hold = true; let retry: Promise<boolean>;
    await act(async () => { retry = store.retryRoundSave(); });
    await act(async () => { retryDeviceSave(); });
    expect(h.releases).toHaveLength(1);
    await act(async () => { h.releases[0]!(true); expect(await retry!).toBe(true); });
    expect(store.roundSavePending).toBe(false);
  });
  it('clears saved distances with an empty bag, retaining only the preview seed', async () => {
    const initial = store.clubs;
    const preview = process.env.EXPO_PUBLIC_FOUNDER_TOOLS === '1';
    expect(store.founderTools).toBe(preview);
    expect(initial.filter(c => c.slot === 'in_play')).toHaveLength(preview ? 14 : 0);
    await act(async () => { store.addClub('Sand wedge'); });
    const id = store.clubs[0]!.id;
    await act(async () => { store.setWedgeCarry(id, 'full', 90); });
    expect(Object.keys(store.wedges)).toContain(id);
    await act(async () => { replaceScanBag([]); });
    expect(store.clubs).toEqual(preview ? initial : []);
    expect(store.wedges).toEqual({});
  });
  it('retains failed score/stats edits and retries the latest complete record', async () => {
    fail = true;
    await act(async () => { store.setStrokes(1, 7); store.setManualYards(1, 123); store.setPutts(1, 2); });
    expect(store.roundSaveFailed).toBe(true); expect(store.holes[0]).toBe(7);
    expect(JSON.parse(values.get(ROUND_KEY)!).holes[0]).toBeNull();
    fail = false;
    await act(async () => { expect(await store.retryRoundSave()).toBe(true); });
    expect(store.roundSaveFailed).toBe(false); expect(store.roundSavePending).toBe(false);
    const saved = JSON.parse(values.get(ROUND_KEY)!);
    expect(saved.holes[0]).toBe(7); expect(saved.manualYards['1']).toBe(123); expect(saved.putts[0]).toBe(2);
  });
  it('does not certify an older retry after the user edits again', async () => {
    h.hold = true; let retry: Promise<boolean>;
    await act(async () => { retry = store.retryRoundSave(); });
    await act(async () => { store.setStrokes(1, 8); });
    expect(h.releases).toHaveLength(2); expect(store.roundSavePending).toBe(true);
    await act(async () => { h.releases[0]!(true); expect(await retry!).toBe(false); });
    expect(store.roundSavePending).toBe(true);
    await act(async () => { h.releases[1]!(false); });
    expect(store.roundSaveFailed).toBe(true);
  });
  it('ignores an older completion after the latest attempt failed', async () => {
    h.hold = true; let retry: Promise<boolean>;
    await act(async () => { retry = store.retryRoundSave(); });
    await act(async () => { store.setStrokes(2, 4); });
    await act(async () => { h.releases[1]!(false); });
    expect(store.roundSaveFailed).toBe(true);
    await act(async () => { h.releases[0]!(true); expect(await retry!).toBe(false); });
    expect(store.roundSaveFailed).toBe(true); expect(store.roundSavePending).toBe(true);
  });
});

it('keeps an unrelated phone bag off the starting 14 and respects an explicit substitution', () => {
  const seed = Array.from({ length: 14 }, (_, i) => ({
    id: 'fixture-' + i, label: 'Club ' + i, slot: 'in_play' as const, note: null
  }));
  const extra = { id: 'extra', label: 'Extra club', slot: 'in_play' as const, note: null };
  const restore = (clubs: Parameters<typeof mergePlayingIntoBag>[1]) =>
    restoreBag(mergePlayingIntoBag([], clubs), seed).filter(c => c.slot === 'in_play').map(c => c.id);
  expect(restore([extra])).toEqual(seed.map(c => c.id));
  expect(restore([{ ...seed[0]!, slot: 'testing' }, extra])).toEqual([...seed.slice(1).map(c => c.id), extra.id]);
});
