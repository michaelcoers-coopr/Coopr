import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GPS_DISPLAY_POLICY, resetGpsPermissionCache, subscribeGps } from '../src/gps-fix';

const location = vi.hoisted(() => ({ permission: vi.fn(), watch: vi.fn(), remove: vi.fn() }));
vi.mock('expo-location', () => ({
  Accuracy: { BestForNavigation: 6 },
  requestForegroundPermissionsAsync: location.permission,
  watchPositionAsync: location.watch,
}));

const now = 1_800_000_000_000;
const valid = () => ({ timestamp: Date.now(), coords: { latitude: 47.2, longitude: -122.3, accuracy: 5 } });
let stop: (() => void) | undefined;
async function start() {
  const emit = vi.fn();
  stop = subscribeGps(emit);
  await vi.waitFor(() => expect(location.watch).toHaveBeenCalled());
  return { emit, fix: location.watch.mock.calls[0]![1] as (value: unknown) => void, fail: location.watch.mock.calls[0]![2] as () => void };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.clearAllMocks();
  resetGpsPermissionCache();
  location.permission.mockResolvedValue({ status: 'granted' });
  location.watch.mockResolvedValue({ remove: location.remove });
});
afterEach(() => { stop?.(); stop = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('live GPS eligibility and lifetime', () => {
  it('expires a valid observation and refreshes its lifetime for a new observation at identical coordinates', async () => {
    const { emit, fix } = await start();
    fix(valid());
    expect(emit).toHaveBeenLastCalledWith({ lat: 47.2, lon: -122.3 });
    await vi.advanceTimersByTimeAsync(20_000);
    fix(valid());
    await vi.advanceTimersByTimeAsync(20_000);
    expect(emit).toHaveBeenLastCalledWith({ lat: 47.2, lon: -122.3 });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(emit).toHaveBeenLastCalledWith(null);
  });

  it.each([
    { timestamp: now - GPS_DISPLAY_POLICY.maxAgeMs },
    { timestamp: now + 10_000 },
    { timestamp: NaN },
    { mocked: true },
    { coords: { latitude: 91, longitude: 0, accuracy: 5 } },
    { coords: { latitude: 0, longitude: Infinity, accuracy: 5 } },
    { coords: { latitude: 0, longitude: 0, accuracy: null } },
    { coords: { latitude: 0, longitude: 0, accuracy: 9999 } },
    { coords: { latitude: 0, longitude: 0, accuracy: -1 } },
  ])('clears the prior live observation for an ineligible fix %j', async (patch) => {
    const { emit, fix } = await start();
    fix(valid());
    fix({ ...valid(), ...patch });
    expect(emit).toHaveBeenLastCalledWith(null);
  });

  it('uses remaining observation age rather than granting every cached fix thirty new seconds', async () => {
    const { emit, fix } = await start();
    fix({ ...valid(), timestamp: Date.now() - 29_000 });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(emit).toHaveBeenLastCalledWith(null);
  });

  it('clears location on watch failure and ignores callbacks after cleanup', async () => {
    const { emit, fix, fail } = await start();
    fix(valid()); fail();
    expect(emit).toHaveBeenLastCalledWith(null);
    stop!(); stop = undefined;
    const calls = emit.mock.calls.length;
    fix(valid()); fail();
    await vi.advanceTimersByTimeAsync(40_000);
    expect(emit).toHaveBeenCalledTimes(calls);
    expect(location.remove).toHaveBeenCalledOnce();
  });

  it('never turns a stored desk preset into live coordinates', async () => {
    vi.stubGlobal('localStorage', { getItem: () => 'tee' });
    const { emit } = await start();
    expect(emit.mock.calls.every(([value]) => value === null)).toBe(true);
    expect(location.watch).toHaveBeenCalledOnce();
  });

  it('removes a subscription that resolves after unmount', async () => {
    let resolve!: (value: { remove: () => void }) => void;
    location.watch.mockImplementation(() => new Promise((done) => { resolve = done; }));
    await start();
    stop!(); stop = undefined;
    resolve({ remove: location.remove });
    await Promise.resolve();
    expect(location.remove).toHaveBeenCalledOnce();
  });
});

it('does not ask again after location permission is denied', async () => {
  location.permission.mockResolvedValue({ status: 'denied' });
  const first = subscribeGps(vi.fn());
  await vi.dynamicImportSettled();
  expect(location.permission).toHaveBeenCalledTimes(1);
  expect(location.watch).not.toHaveBeenCalled();
  first();
  const second = subscribeGps(vi.fn());
  await vi.dynamicImportSettled();
  expect(location.permission).toHaveBeenCalledTimes(1);
  expect(location.watch).not.toHaveBeenCalled();
  second();
});

it('does not ask for permission when the screen closes before the location module resolves', async () => {
  const remove = subscribeGps(vi.fn());
  remove();
  await vi.dynamicImportSettled();
  expect(location.permission).not.toHaveBeenCalled();
  expect(location.watch).not.toHaveBeenCalled();
});
