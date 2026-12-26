import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { createElement } from 'react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { useFullToolsSave } from '../src/full-tools-save';
const h = vi.hoisted(() => ({
  deviceFailed: true, legacyFailed: true, failDevice: true, failLegacy: true,
  pending: false, blocked: false, prevent: null as null | ((input: { repeat: () => void }) => void),
  release: null as null | (() => void), hold: false, retryCount: 0, disableCount: 0,
}));
vi.mock('expo-router', () => ({ usePreventRemove: (blocked: boolean, callback: typeof h.prevent) => { h.blocked = blocked; h.prevent = callback; return () => { h.disableCount++; }; } }));
vi.mock('../src/device-store', () => ({
  deviceSaveFailed: () => h.deviceFailed,
  retryDeviceSave: () => { h.deviceFailed = h.failDevice; return !h.deviceFailed; },
}));
vi.mock('../src/personal-round-save', () => ({ useRoundSaveFailed: () => h.deviceFailed }));
const retryLegacy = async () => {
  h.retryCount++;
  if (h.hold) await new Promise<void>((resolve) => { h.release = resolve; });
  h.legacyFailed = h.failLegacy;
  return !h.legacyFailed;
};
vi.mock('../src/local-store', () => ({ useLocalStore: () => ({ roundSaveFailed: h.legacyFailed, roundSavePending: h.pending, retryRoundSave: retryLegacy }) }));
let current: ReturnType<typeof useFullToolsSave>;
let renderer: ReactTestRenderer | undefined;
function Harness() { current = useFullToolsSave(); return null; }
beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(h, { deviceFailed: true, legacyFailed: true, failDevice: true, failLegacy: true, pending: false, blocked: false, release: null, hold: false, retryCount: 0, disableCount: 0 });
  await act(async () => { renderer = create(createElement(Harness)); });
});
afterEach(async () => { if (renderer) await act(async () => renderer!.unmount()); renderer = undefined; });
describe('Full Tools confirmed saving', () => {
  it('shows failure and refuses app departure until both copies save', async () => {
    const leave = vi.fn();
    expect(current.failed).toBe(true); expect(h.blocked).toBe(true);
    await act(async () => { await current.leave(leave); });
    expect(leave).not.toHaveBeenCalled();
    h.failDevice = false;
    await act(async () => { await current.leave(leave); });
    expect(leave).not.toHaveBeenCalled(); expect(current.failed).toBe(true);
    h.failLegacy = false;
    await act(async () => { await current.leave(leave); });
    expect(leave).toHaveBeenCalledTimes(1); expect(current.failed).toBe(false); expect(h.disableCount).toBe(1);
  });
  it('repeats navigator removal only after a confirmed retry', async () => {
    const repeat = vi.fn();
    await act(async () => { h.prevent!({ repeat }); });
    expect(repeat).not.toHaveBeenCalled();
    h.failDevice = h.failLegacy = false;
    await act(async () => { h.prevent!({ repeat }); });
    expect(repeat).toHaveBeenCalledTimes(1);
  });
  it('prevents duplicate requests while saving and never navigates after unmount', async () => {
    h.failDevice = h.failLegacy = false; h.hold = true;
    const leave = vi.fn(); let first: Promise<void>;
    await act(async () => { first = current.leave(leave); });
    expect(current.saving).toBe(true);
    await act(async () => { await current.leave(leave); });
    expect(h.retryCount).toBe(1);
    await act(async () => { renderer!.unmount(); }); renderer = undefined;
    await act(async () => { h.release!(); await first!; });
    expect(leave).not.toHaveBeenCalled();
  });
  it('protects removal while a newer record has not been confirmed', async () => {
    h.deviceFailed = h.legacyFailed = false; h.pending = true;
    await act(async () => { renderer!.update(createElement(Harness)); });
    expect(current.failed).toBe(false); expect(h.blocked).toBe(true);
  });
});
