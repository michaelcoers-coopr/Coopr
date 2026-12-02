import { createPrivateKey, sign } from 'node:crypto';

/**
 * Apple WeatherKit REST. The private key stays on the server.
 * WEATHERKIT_KEY_ID, WEATHERKIT_TEAM_ID, WEATHERKIT_SERVICE_ID, WEATHERKIT_PRIVATE_KEY.
 * Never prefix those with EXPO_PUBLIC_ and never commit a key.
 */

export const WEATHERKIT_LEGAL_URL = 'https://weatherkit.apple.com/legal-attribution.html';
export const WEATHER_CACHE_MS = 8 * 60 * 1000;
const TOKEN_SECONDS = 10 * 60;

export interface WeatherKitConfig {
  keyId: string;
  teamId: string;
  serviceId: string;
  privateKeyPem: string;
}

export interface LiveSky {
  available: true;
  temperatureF: number;
  windMph: number;
  windFromDeg: number;
  precipInPerHour: number | null;
  condition: string | null;
  attribution: { name: 'Apple Weather'; legalUrl: string };
}

export function celsiusToFahrenheit(celsius: number): number {
  return Math.round((celsius * 9) / 5 + 32);
}

export function kilometersPerHourToMph(kmh: number): number {
  return Math.round(kmh * 0.621371 * 10) / 10;
}

export function millimetersPerHourToInches(mm: number): number {
  return Math.round((mm / 25.4) * 100) / 100;
}

export function readWeatherKitConfig(env: Record<string, string | undefined>): WeatherKitConfig | null {
  const keyId = env.WEATHERKIT_KEY_ID?.trim() ?? '';
  const teamId = env.WEATHERKIT_TEAM_ID?.trim() ?? '';
  const serviceId = env.WEATHERKIT_SERVICE_ID?.trim() ?? '';
  const privateKeyPem = env.WEATHERKIT_PRIVATE_KEY?.trim() ?? '';
  if (!keyId || !teamId || !serviceId || !privateKeyPem) return null;
  return { keyId, teamId, serviceId, privateKeyPem };
}

function base64url(value: Buffer | string): string {
  const buffer = typeof value === 'string' ? Buffer.from(value) : value;
  return buffer.toString('base64url');
}

/** ES256 JWT. Header kid is the key id. Header id is team.service. Claims iss and sub match Apple's REST guide. */
export function buildWeatherKitJwt(config: WeatherKitConfig, nowSec: number): string {
  const header = { alg: 'ES256', kid: config.keyId, id: `${config.teamId}.${config.serviceId}` };
  const payload = { iss: config.teamId, iat: nowSec, exp: nowSec + TOKEN_SECONDS, sub: config.serviceId };
  const signingInput = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
  const pem = config.privateKeyPem.includes('\\n') ? config.privateKeyPem.replace(/\\n/g, '\n') : config.privateKeyPem;
  const signature = sign('sha256', Buffer.from(signingInput), {
    key: createPrivateKey(pem),
    dsaEncoding: 'ieee-p1363',
  });
  return `${signingInput}.${base64url(signature)}`;
}

export function decodeJwtPart(token: string, index: 0 | 1): Record<string, unknown> {
  const part = token.split('.')[index];
  if (!part) throw new Error('jwt');
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
}

export function parseWeatherKit(payload: unknown): LiveSky | { error: string } {
  if (typeof payload !== 'object' || payload === null) return { error: 'Weather was not JSON.' };
  const current = (payload as { currentWeather?: unknown }).currentWeather;
  if (typeof current !== 'object' || current === null) return { error: 'Weather had no current observation.' };
  const row = current as { temperature?: unknown; windSpeed?: unknown; windDirection?: unknown; precipitationIntensity?: unknown; conditionCode?: unknown };
  if (typeof row.temperature !== 'number' || typeof row.windSpeed !== 'number' || typeof row.windDirection !== 'number') {
    return { error: 'Weather left out temperature or wind.' };
  }
  const precip = typeof row.precipitationIntensity === 'number' && Number.isFinite(row.precipitationIntensity) ? millimetersPerHourToInches(row.precipitationIntensity) : null;
  return {
    available: true,
    temperatureF: celsiusToFahrenheit(row.temperature),
    windMph: kilometersPerHourToMph(row.windSpeed),
    windFromDeg: row.windDirection,
    precipInPerHour: precip,
    condition: typeof row.conditionCode === 'string' ? row.conditionCode : null,
    attribution: { name: 'Apple Weather', legalUrl: WEATHERKIT_LEGAL_URL },
  };
}

interface CacheEntry {
  at: number;
  body: string;
}

const cache = new Map<string, CacheEntry>();

export function clearWeatherCache(): void {
  cache.clear();
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

/**
 * Signs a short-lived token and reads WeatherKit. Missing config and upstream
 * failures return available:false so a round still plays. Responses are cached
 * for about eight minutes. This route has no rate limit and no Upstash.
 */
export async function serveWeather(
  request: Request,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
): Promise<Response> {
  let lat = Number.NaN;
  let lon = Number.NaN;
  try {
    const url = new URL(request.url);
    lat = Number(url.searchParams.get('lat'));
    lon = Number(url.searchParams.get('lon'));
  } catch {
    return json(400, { available: false, reason: 'Weather needs a latitude and longitude.' });
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return json(400, { available: false, reason: 'Weather needs a latitude and longitude.' });
  }
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  const hit = cache.get(key);
  if (hit && now - hit.at < WEATHER_CACHE_MS) {
    return new Response(hit.body, { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }
  const config = readWeatherKitConfig(env);
  if (!config) return json(200, { available: false, reason: 'WeatherKit is not configured.' });
  try {
    const token = buildWeatherKitJwt(config, Math.floor(now / 1000));
    const endpoint = `https://weatherkit.apple.com/api/v1/weather/en/${lat}/${lon}?dataSets=currentWeather,forecastHourly&timezone=America/Los_Angeles`;
    const response = await fetchImpl(endpoint, { headers: { authorization: `Bearer ${token}` } });
    if (!response.ok) return json(200, { available: false, reason: 'Weather is unavailable.' });
    const parsed = parseWeatherKit(await response.json());
    if ('error' in parsed) return json(200, { available: false, reason: 'Weather is unavailable.' });
    const body = JSON.stringify(parsed);
    cache.set(key, { at: now, body });
    return new Response(body, { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  } catch {
    return json(200, { available: false, reason: 'Weather is unavailable.' });
  }
}
