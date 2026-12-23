import { afterEach, expect, it, vi } from 'vitest';
import { calculateDistance, parseOpenMeteoCurrent, openMeteoCurrentUrl } from '@coopr/engine';
import { parseWeatherKit } from '../src/weatherkit';
import { readWeather } from '../src/weather';

afterEach(() => vi.unstubAllGlobals());
it('carries actual observation time and rejects non-finite weather', () => {
  const current = { time: 1800000000, temperature_2m: 75, wind_speed_10m: 5, wind_direction_10m: 0 };
  const parsed = parseOpenMeteoCurrent({ current });
  expect(parsed).toMatchObject({ observedAt: 1800000000000 });
  expect(new URL(openMeteoCurrentUrl(47, -122)).searchParams.get('timeformat')).toBe('unixtime');
  expect(parseOpenMeteoCurrent({ current: { ...current, time: undefined } })).toMatchObject({ observedAt: null });
  expect(parseOpenMeteoCurrent({ current: { ...current, wind_speed_10m: NaN } })).toHaveProperty('error');
  expect(parseWeatherKit({ currentWeather: { asOf: '2026-12-05T12:00:00Z', temperature: 20, windSpeed: 0, windDirection: 0 } })).toMatchObject({ observedAt: Date.parse('2026-12-05T12:00:00Z') });
  expect(parseWeatherKit({ currentWeather: { temperature: NaN, windSpeed: 0, windDirection: 0 } })).toHaveProperty('error');
});
it('projects weather on the actual player-to-target line and binds the returned scope', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('elevation?') ? { elevation: [10, 10] } : {
    current: { time: 1800000000, temperature_2m: 75, wind_speed_10m: 10, wind_direction_10m: 90 },
  }))));
  const read = await readWeather({ at: { lat: 0, lon: 0 }, player: { lat: 0, lon: 0 }, greenCenter: { lat: 0, lon: .001 }, holeLine: [{ lat: 0, lon: 0 }, { lat: .001, lon: 0 }], targetKey: 'hole-4-target' });
  expect(read.headwindMph).toBeCloseTo(10); expect(read.targetKey).toBe('hole-4-target');
  const result = calculateDistance({ context: 'shot', rawYards: 100, headwindMph: read.headwindMph, temperatureF: read.current!.temperatureF, elevationFeet: 0,
    target: { id: 't', kind: 'manual' }, now: 1800000000000 + 15 * 60000,
    evidence: { raw: { source: 'manual' }, wind: { source: 'weather', observedAt: read.current!.observedAt }, temperature: { source: 'weather', observedAt: read.current!.observedAt }, elevation: { source: 'manual', targetId: 't' } } });
  expect(result).toMatchObject({ playsLikeYards: null });
});

it('stops after cancellation even when a late weather response ignores the abort signal', async () => {
  const controller = new AbortController();
  const fetchMock = vi.fn(async (_url: string, options: RequestInit) => {
    expect(options.signal).toBe(controller.signal);
    controller.abort();
    return Response.json({ current: { time: 1800000000, temperature_2m: 75, wind_speed_10m: 5, wind_direction_10m: 0 } });
  });
  vi.stubGlobal('fetch', fetchMock);
  const point = { lat: 0, lon: 0 };
  const input = { at: point, player: point, greenCenter: { lat: 0, lon: .001 }, holeLine: [], signal: controller.signal };
  expect(await readWeather(input)).toMatchObject({ current: null, headwindMph: null, elevationFeet: null });
  await readWeather(input);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
