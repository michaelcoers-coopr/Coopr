import { auburnCourse } from '@coopr/course';
import type { LiveSky } from './weatherkit';
import { extractionUrl } from './extract-client';

export type CourseWeather = LiveSky | { available: false; reason: string };

/** The caddie host when one is configured, otherwise the same origin on web. The phone never signs WeatherKit. */
export function weatherUrl(): string | null {
  const hosted = extractionUrl();
  if (hosted) return hosted;
  if (typeof window !== 'undefined') return '';
  return null;
}

export async function readCourseWeather(latitude: number, longitude: number, fetchImpl: typeof fetch = fetch): Promise<CourseWeather> {
  const origin = weatherUrl();
  if (origin == null) return { available: false, reason: 'Weather is unavailable.' };
  try {
    const response = await fetchImpl(`${origin}/v1/weather?lat=${latitude}&lon=${longitude}`);
    if (!response.ok) return { available: false, reason: 'Weather is unavailable.' };
    const body: unknown = await response.json();
    if (typeof body !== 'object' || body === null || (body as { available?: unknown }).available !== true) {
      const reason = typeof body === 'object' && body !== null && typeof (body as { reason?: unknown }).reason === 'string' ? (body as { reason: string }).reason : 'Weather is unavailable.';
      return { available: false, reason };
    }
    const sky = body as LiveSky;
    if (![sky.temperatureF, sky.windMph, sky.windFromDeg].every(Number.isFinite)
      || !sky.attribution || typeof sky.attribution.legalUrl !== 'string'
      || !sky.attribution.legalUrl.startsWith('https://')) return { available: false, reason: 'Weather is unavailable.' };
    return sky;
  } catch {
    return { available: false, reason: 'Weather is unavailable.' };
  }
}

export async function readAuburnWeather(fetchImpl: typeof fetch = fetch): Promise<CourseWeather> {
  const { latitude, longitude } = auburnCourse;
  return readCourseWeather(latitude, longitude, fetchImpl);
}
