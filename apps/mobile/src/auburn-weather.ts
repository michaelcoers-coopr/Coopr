import {nearbyStation,stationWeather,type StationSky} from './station-weather'
import { auburnCourse } from '@coopr/course';
import type { LiveSky } from './weatherkit';
import { extractionUrl } from './extract-client';
import { hostedAuthHeaders } from './install-client';

export type CourseWeather = (LiveSky & { reading?: 'hosted' }) | StationSky | { available: false; reason: string; setup?: 'host' | 'provider' };

/** The caddie host when one is configured, otherwise the same origin on web. The phone never signs WeatherKit. */
export function weatherUrl(): string | null {
  const hosted = extractionUrl();
  if (hosted) return hosted;
  // Native runtimes can expose a window object without a browser origin.
  if (typeof window !== 'undefined' && /^https?:$/.test(window.location?.protocol ?? '')) return '';
  return null;
}

async function readHosted(latitude: number, longitude: number, fetchImpl: typeof fetch, signal?: AbortSignal): Promise<CourseWeather> {
  const origin = weatherUrl();
  if (origin == null) return { available: false, setup: 'host', reason: 'Weather is not connected in this build.' };
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetchImpl(`${origin}/v1/weather?lat=${latitude}&lon=${longitude}`, {
      signal: controller.signal,
      headers: await hostedAuthHeaders(fetchImpl),
    });
    if (!response.ok) return { available: false, reason: 'Weather is unavailable.' };
    const body: unknown = await response.json();
    if (typeof body !== 'object' || body === null || (body as { available?: unknown }).available !== true) {
      const reason = typeof body === 'object' && body !== null && typeof (body as { reason?: unknown }).reason === 'string' ? (body as { reason: string }).reason : 'Weather is unavailable.';
      if (reason === 'WeatherKit is not configured.') {
        return { available: false, setup: 'provider', reason: 'The weather service needs setup.' };
      }
      return { available: false, reason: 'Weather is unavailable.' };
    }
    const sky = body as LiveSky;
    if (nearbyStation(latitude, longitude) && sky.observedAt == null) {
      return { available: false, reason: 'Missing observation time.' };
    }
    if (sky.windMph < 0 || sky.windFromDeg < 0 || sky.windFromDeg > 360 ||
        (sky.observedAt != null && (!Number.isFinite(sky.observedAt) ||
          sky.observedAt > Date.now() + 60000 || Date.now() - sky.observedAt >= 90 * 60000))) {
      return { available: false, reason: 'Weather reading expired or invalid.' };
    }
    if (![sky.temperatureF, sky.windMph, sky.windFromDeg].every(Number.isFinite)
      || !sky.attribution || typeof sky.attribution.legalUrl !== 'string'
      || sky.attribution.legalUrl !== 'https://weatherkit.apple.com/legal-attribution.html') return { available: false, reason: 'Weather is unavailable.' };
    const { station: _ignored, ...hostedSky } = sky as LiveSky & { station?: unknown };
    return { ...hostedSky, reading: 'hosted' as const };
  } catch {
    return { available: false, reason: 'Could not reach the weather service.' };
  } finally {
    signal?.removeEventListener('abort', abort);
    clearTimeout(timeout);
  }
}

export async function readAuburnWeather(fetchImpl: typeof fetch = fetch): Promise<CourseWeather> {
  const { latitude, longitude } = auburnCourse;
  return readCourseWeather(latitude, longitude, fetchImpl);
}

export async function readCourseWeather(
  latitude: number, longitude: number, request: typeof fetch = fetch, signal?: AbortSignal,
): Promise<CourseWeather> {
  const cancelled = { available: false, reason: 'Weather paused.' } as const;
  if (signal?.aborted) return cancelled;
  const hosted = await readHosted(latitude, longitude, request, signal);
  if (signal?.aborted) return cancelled;
  if (hosted.available) return hosted;
  const station = nearbyStation(latitude, longitude);
  if (!station) return hosted;
  const sky = await stationWeather(station, request, signal);
  if (signal?.aborted) return cancelled;
  return sky ?? { available: false, reason: 'Nearby weather is unavailable.' };
}
