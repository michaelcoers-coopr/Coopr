import { createElement, useEffect } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import { readCourseWeather, weatherUrl } from '../src/auburn-weather';
import { useCourseWeather } from '../src/use-course-weather';
import { resetInstallClient } from '../src/install-client';

vi.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
}));
vi.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) }, Linking: { openURL: vi.fn() } }));

afterEach(() => {
  resetInstallClient();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function installOk() {
  return Response.json({ token: 'v1.' + 'a'.repeat(32) + '.' + Date.now() + '.sig', installId: 'a'.repeat(32) });
}

it('never tries a relative URL on a native window without an origin', async () => {
  vi.stubEnv('EXPO_PUBLIC_EXTRACT_URL', '');
  vi.stubGlobal('window', {});
  const request = vi.fn();
  expect(await readCourseWeather(47, -122, request)).toMatchObject({ available: false, setup: 'host' });
  expect(request).not.toHaveBeenCalled();
  vi.stubGlobal('window', { location: { protocol: 'https:' } });
  expect(weatherUrl()).toBe('');
});

it('distinguishes missing WeatherKit setup from transient provider errors', async () => {
  vi.stubEnv('EXPO_PUBLIC_EXTRACT_URL', 'https://example.invalid');
  const request = vi.fn()
    .mockResolvedValueOnce(installOk())
    .mockResolvedValueOnce(Response.json({ available: false, reason: 'WeatherKit is not configured.' }))
    .mockResolvedValueOnce(Response.json({ available: false, reason: 'private upstream message' }));
  expect(await readCourseWeather(47, -122, request)).toMatchObject({ available: false, setup: 'provider' });
  expect(await readCourseWeather(47, -122, request)).toEqual({ available: false, reason: 'Weather is unavailable.' });
});

it('ends a stalled request so the player can retry', async () => {
  vi.useFakeTimers();
  vi.stubEnv('EXPO_PUBLIC_EXTRACT_URL', 'https://example.invalid');
  const result = readCourseWeather(47, -122, (url, options) => {
    if (String(url).includes('/v1/install')) return Promise.resolve(installOk());
    return new Promise((_, reject) => {
      options?.signal?.addEventListener('abort', () => reject(new Error('timeout')));
    });
  });
  await vi.advanceTimersByTimeAsync(8000);
  expect(await result).toMatchObject({ available: false });
});

it('fails quietly and uses wind only after a successful refresh', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubEnv('EXPO_PUBLIC_EXTRACT_URL', 'https://example.invalid/');
  const request = vi.fn()
    .mockResolvedValueOnce(installOk())
    .mockRejectedValueOnce(new Error('network'))
    .mockResolvedValueOnce(Response.json({
      available: true, windMph: 8, windFromDeg: 20, temperatureF: 51,
      attribution: { legalUrl: 'https://weatherkit.apple.com/legal-attribution.html' },
    }));
  vi.stubGlobal('fetch', request);
  let state!: ReturnType<typeof useCourseWeather>;
  function Probe() {
    state = useCourseWeather({ latitude: 47, longitude: -122 });
    return null;
  }
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(createElement(Probe)); });
  expect(state).toMatchObject({ weatherLabel: '', sky: { available: false } });
  expect(state.onWeather).toBeUndefined();
  await act(async () => { tree.unmount(); });
  await act(async () => { tree = create(createElement(Probe)); });
  expect(request.mock.calls.some((call) => call[0] === 'https://example.invalid/v1/weather?lat=47&lon=-122')).toBe(true);
  expect(request.mock.calls.filter((call) => String(call[0]).includes('/v1/weather')).length).toBe(2);
  expect(state).toMatchObject({ weatherLabel: '51°', sky: { available: true, windMph: 8 } });
  await act(async () => { tree.unmount(); });
});

it('rejects stale or invalid hosted observations', async () => {
  vi.stubEnv('EXPO_PUBLIC_EXTRACT_URL', 'https://example.invalid');
  for (const values of [{ observedAt: Date.now() - 91 * 60000 }, { windMph: -1 }, { windFromDeg: 500 }]) {
    const request = vi.fn(async (url) => String(url).includes('/v1/install') ? installOk() : Response.json({ available: true, windMph: 7, windFromDeg: 0,
      temperatureF: 60, attribution: { legalUrl: 'https://weatherkit.apple.com/legal-attribution.html' }, ...values }));
    expect(await readCourseWeather(47, -122, request)).toMatchObject({ available: false });
  }
});

it('joins simultaneous reads but permits retry after a failed station request', async () => {
  const { stationWeather } = await import('../src/station-weather');
  const request = vi.fn(async () => new Response(null, { status: 503 }));
  await Promise.all([stationWeather('KSEA', request), stationWeather('KSEA', request)]);
  expect(request).toHaveBeenCalledTimes(1);
  await stationWeather('KSEA', request);
  expect(request).toHaveBeenCalledTimes(2);
});

it('never starts a restricted reader and cancels pending practice weather before fallback', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubEnv('EXPO_PUBLIC_EXTRACT_URL', 'https://example.invalid');
  const { auburnCourse } = await import('@coopr/course');
  const pending = Promise.withResolvers<Response>();
  const request = vi.fn((url: string) => String(url).includes('/v1/install') ? Promise.resolve(installOk()) : pending.promise);
  vi.stubGlobal('fetch', request);
  let state!: ReturnType<typeof useCourseWeather>;
  function Probe({ enabled }: { enabled: boolean }) {
    state = useCourseWeather(enabled ? auburnCourse : null);
    return null;
  }
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(createElement(Probe, { enabled: false })); });
  expect(request).not.toHaveBeenCalled();
  await act(async () => tree.update(createElement(Probe, { enabled: true })));
  const weatherCall = request.mock.calls.find((call) => String(call[0]).includes('/v1/weather'));
  const signal = weatherCall![1].signal;
  expect(signal.aborted).toBe(false);
  await act(async () => tree.update(createElement(Probe, { enabled: false })));
  expect(signal.aborted).toBe(true);
  await act(async () => pending.resolve(new Response(null, { status: 503 })));
  expect(request.mock.calls.filter((call) => String(call[0]).includes('/v1/weather'))).toHaveLength(1);
  expect(state.sky.available).toBe(false);
  expect(state.onWeather).toBeUndefined();
  await act(async () => tree.unmount());
});

it('aborts an in-flight station fallback when its practice session ends', async () => {
  vi.stubEnv('EXPO_PUBLIC_EXTRACT_URL', 'https://example.invalid');
  const { highCedarsCourse: c } = await import('@coopr/course');
  const controller = new AbortController();
  const started = Promise.withResolvers<AbortSignal>();
  const result = readCourseWeather(c.latitude, c.longitude, async (url, init) => {
    if (!String(url).includes('api.weather.gov')) return new Response(null, { status: 503 });
    return new Promise<Response>((_, reject) => {
      started.resolve(init!.signal!);
      init!.signal!.addEventListener('abort', () => reject(Error('aborted')));
    });
  }, controller.signal);
  const signal = await started.promise;
  controller.abort();
  expect(signal.aborted).toBe(true);
  expect((await result).available).toBe(false);
});

it('expires the observation at 90 minutes even between scheduled polls', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubEnv('EXPO_PUBLIC_EXTRACT_URL', 'https://example.invalid');
  const sky = { available: true, observedAt: Date.now() - 90 * 60000 + 1000, temperatureF: 54,
    windMph: 3, windFromDeg: 170, attribution: { legalUrl: 'https://weatherkit.apple.com/legal-attribution.html' } };
  const request = vi.fn(async (url: string) => String(url).includes('/v1/install') ? installOk() : Response.json(sky));
  vi.stubGlobal('fetch', request);
  let state!: ReturnType<typeof useCourseWeather>, tree!: ReactTestRenderer;
  function Probe() { state = useCourseWeather({ latitude: 47, longitude: -122 }); return null; }
  await act(async () => { tree = create(createElement(Probe)); });
  expect(state.sky.available).toBe(true);
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(state.sky.available).toBe(false);
  expect(request.mock.calls.filter((call) => String(call[0]).includes('/v1/weather'))).toHaveLength(2);
  await act(async () => tree.unmount());
});
