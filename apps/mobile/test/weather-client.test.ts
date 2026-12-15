import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import { readCourseWeather, weatherUrl } from '../src/auburn-weather';
import { useCourseWeather } from '../src/use-course-weather';

vi.mock('react-native', () => ({ Linking: { openURL: vi.fn() } }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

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
  const request = vi.fn().mockResolvedValueOnce(Response.json({ available: false, reason: 'WeatherKit is not configured.' }))
    .mockResolvedValueOnce(Response.json({ available: false, reason: 'private upstream message' }));
  expect(await readCourseWeather(47, -122, request)).toMatchObject({ available: false, setup: 'provider' });
  expect(await readCourseWeather(47, -122, request)).toEqual({ available: false, reason: 'Weather is unavailable.' });
});

it('ends a stalled request so the player can retry', async () => {
  vi.useFakeTimers();
  vi.stubEnv('EXPO_PUBLIC_EXTRACT_URL', 'https://example.invalid');
  const result = readCourseWeather(47, -122, (_, options) => new Promise((_, reject) => {
    options?.signal?.addEventListener('abort', () => reject(new Error('timeout')));
  }));
  await vi.advanceTimersByTimeAsync(8000);
  expect(await result).toMatchObject({ available: false });
});

it('retries on demand and uses the returned wind only after success', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubEnv('EXPO_PUBLIC_EXTRACT_URL', 'https://example.invalid/');
  const request = vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(Response.json({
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
  expect(state).toMatchObject({ weatherLabel: 'Retry', sky: { available: false } });
  await act(async () => { state.onWeather?.(); });
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1]?.[0]).toBe('https://example.invalid/v1/weather?lat=47&lon=-122');
  expect(state).toMatchObject({ weatherLabel: '51°', sky: { available: true, windMph: 8 } });
  await act(async () => { tree.unmount(); });
});
