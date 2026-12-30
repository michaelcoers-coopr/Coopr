import { auburnCourse, highCedarsCourse } from '@coopr/course';
import type { LiveSky } from './weatherkit';

type Station = 'KSEA' | 'KPLU';
export type StationSky = Omit<LiveSky, 'attribution'> & {
  observedAt: number;
  station: Station;
  reading: 'station';
  attribution: { name: 'NWS'; legalUrl: string };
};
export function nearbyStation(lat: number, lon: number): Station | null {
  if (lat === auburnCourse.latitude && lon === auburnCourse.longitude) return 'KSEA';
  if (lat === highCedarsCourse.latitude && lon === highCedarsCourse.longitude) return 'KPLU';
  return null;
}
type Value = { unitCode?: unknown; value?: unknown; qualityControl?: unknown };
function reading(item: Value | undefined, unit: string) {
  return item?.unitCode === 'wmoUnit:' + unit &&
    typeof item.value === 'number' &&
    Number.isFinite(item.value) &&
    !['X', 'Q', 'Z', 'B'].includes(String(item.qualityControl))
    ? item.value
    : null;
}
export function observation(payload: unknown, id: Station, now: number): StationSky | null {
  const p = (
    payload as {
      properties?: {
        station?: string;
        timestamp?: string;
        temperature?: Value;
        windSpeed?: Value;
        windDirection?: Value;
      };
    }
  )?.properties;
  if (!p || typeof p.timestamp !== 'string' || p.station !== 'https://api.weather.gov/stations/' + id) return null;
  const observedAt = Date.parse(p.timestamp);
  if (!Number.isFinite(observedAt) || observedAt > now + 60000 || now - observedAt >= 90 * 60000) return null;
  const temp = reading(p.temperature, 'degC'),
    speed = reading(p.windSpeed, 'km_h-1'),
    direction = reading(p.windDirection, 'degree_(angle)');
  if (
    temp == null ||
    temp < -60 ||
    temp > 60 ||
    speed == null ||
    speed < 0 ||
    speed > 300 ||
    (speed > 0 && direction == null) ||
    (direction != null && (direction < 0 || direction > 360))
  )
    return null;
  return {
    available: true,
    station: id,
    reading: 'station' as const,
    observedAt,
    temperatureF: temp * 1.8 + 32,
    windMph: speed * 0.621371,
    windFromDeg: direction ?? 0,
    condition: null,
    precipInPerHour: null,
    windGustMph: null,
    attribution: { name: 'NWS', legalUrl: 'https://www.weather.gov/wrh/timeseries?site=' + id },
  };
}
const cache = new Map<Station, { sky: StationSky; time: number }>();
// Coalesce Home and round requests only for the same station and transport.
const inflight = new WeakMap<typeof fetch, Map<Station, Promise<StationSky | null>>>();
export function stationWeather(id: Station, request: typeof fetch, signal?: AbortSignal) {
  // Cancellable consumers must never abort another screen's request.
  if (signal) return readStation(id, request, signal);
  const pending = inflight.get(request) ?? new Map<Station, Promise<StationSky | null>>();
  inflight.set(request, pending);
  const existing = pending.get(id);
  if (existing) return existing;
  const task = readStation(id, request).finally(() => pending.delete(id));
  pending.set(id, task);
  return task;
}
async function readStation(id: Station, request: typeof fetch, signal?: AbortSignal) {
  if (signal?.aborted) return null;
  const saved = cache.get(id),
    now = Date.now();
  if (saved && now >= saved.time && now - saved.time < 5 * 60000 && now - saved.sky.observedAt < 90 * 60000) return saved.sky;
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const response = await request('https://api.weather.gov/stations/' + id + '/observations/latest', {
      signal: controller.signal,
      headers: { Accept: 'application/geo+json', 'User-Agent': 'COOPR Preview (app.coopr.mobile.preview)' },
    });
    if (!response.ok) return null;
    const sky = observation(await response.json(), id, Date.now());
    if (controller.signal.aborted) return null;
    if (sky) cache.set(id, { sky, time: Date.now() });
    return sky;
  } catch {
    return null;
  } finally {
    signal?.removeEventListener('abort', abort);
    clearTimeout(timer);
  }
}
export function windLabel(sky: { windMph: number; windFromDeg: number }) {
  return sky.windMph < 0.5
    ? 'Calm'
    : Math.round(sky.windMph) +
        ' mph ' +
        ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(sky.windFromDeg / 45) % 8];
}
