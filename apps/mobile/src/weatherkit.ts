import { checkWeatherBudget, type WeatherBudget } from './weather-budget';
import { createPrivateKey, sign } from 'node:crypto';
import { allowRequest, clientIp } from './api-guard';
import { envInt, installTokenState, readGuardEnv, readInstallToken, type GuardEnv } from './install-auth';
import { allowWindow, logCapTrip, reserveDaily } from './spend-guard';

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

export interface WeatherMark {
  name: 'Apple Weather';
  legalUrl: string;
  /** Dark artwork for a light panel. Null when Apple did not return a logo. */
  logoDarkUrl: string | null;
  /** Light artwork for a dark panel. */
  logoLightUrl: string | null;
}

export interface LiveSky {
  observedAt?: number | null;
  available: true;
  temperatureF: number;
  windMph: number;
  windGustMph: number | null;
  windFromDeg: number;
  precipInPerHour: number | null;
  condition: string | null;
  attribution: WeatherMark;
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

function httpUrl(value: unknown): string | null {
  return typeof value === 'string' && value.startsWith('https://') ? value : null;
}

/** Apple's attribution payload. Field names vary by the locale document, so several keys are accepted. */
export function parseAttribution(payload: unknown): WeatherMark {
  const row = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
  const pick = (...keys: string[]) => {
    for (const key of keys) {
      const url = httpUrl(row[key]);
      if (url) return url;
    }
    return null;
  };
  return {
    name: 'Apple Weather',
    legalUrl: pick('legalPage', 'legalPageURL') ?? WEATHERKIT_LEGAL_URL,
    logoDarkUrl: pick('logoDark@3x', 'logoDark@2x', 'logoDark@1x', 'logoDarkURL', 'logoDark'),
    logoLightUrl: pick('logoLight@3x', 'logoLight@2x', 'logoLight@1x', 'logoLightURL', 'logoLight'),
  };
}

export function parseWeatherKit(payload: unknown, attribution: WeatherMark = parseAttribution(null)): LiveSky | { error: string } {
  if (typeof payload !== 'object' || payload === null) return { error: 'Weather was not JSON.' };
  const current = (payload as { currentWeather?: unknown }).currentWeather;
  if (typeof current !== 'object' || current === null) return { error: 'Weather had no current observation.' };
  const row = current as {
    asOf?: unknown;
    temperature?: unknown;
    windSpeed?: unknown;
    windGust?: unknown;
    windDirection?: unknown;
    precipitationIntensity?: unknown;
    conditionCode?: unknown;
  };
  if (typeof row.temperature !== 'number' || typeof row.windSpeed !== 'number' || typeof row.windDirection !== 'number') {
    return { error: 'Weather left out temperature or wind.' };
  }
  if (![row.temperature, row.windSpeed, row.windDirection].every(Number.isFinite)) return { error: 'Weather contains an invalid observation.' };
  const precip = typeof row.precipitationIntensity === 'number' && Number.isFinite(row.precipitationIntensity) ? millimetersPerHourToInches(row.precipitationIntensity) : null;
  const gust = typeof row.windGust === 'number' && Number.isFinite(row.windGust) ? kilometersPerHourToMph(row.windGust) : null;
  return {
    available: true,
    observedAt: typeof row.asOf === 'string' && /(?:Z|[+-]\d\d:\d\d)$/.test(row.asOf) && Number.isFinite(Date.parse(row.asOf)) ? Date.parse(row.asOf) : null,
    temperatureF: celsiusToFahrenheit(row.temperature),
    windMph: kilometersPerHourToMph(row.windSpeed),
    windGustMph: gust,
    windFromDeg: row.windDirection,
    precipInPerHour: precip,
    condition: typeof row.conditionCode === 'string' ? row.conditionCode : null,
    attribution,
  };
}

interface CacheEntry {
  at: number;
  body: string;
}

const cache = new Map<string, CacheEntry>();
const WEATHER_IP_HITS = new Map<string, number[]>();

export function clearWeatherCache(): void {
  cache.clear();
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

function cachedOrUnavailable(key: string, now: number): Response {
  const hit = cache.get(key);
  if (hit && now - hit.at < WEATHER_CACHE_MS) {
    return new Response(hit.body, { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }
  return json(200, { available: false, reason: 'Weather is unavailable.' });
}

/**
 * Signs a short-lived token and reads WeatherKit. Missing config and upstream
 * failures return available:false so a round still plays. Responses are cached
 * for about eight minutes. Uncached WeatherKit calls need a verified install
 * token, then per-client, per-IP, and global rate limits, then a daily cap.
 */
export async function serveWeather(
  request: Request,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
  budget?: WeatherBudget,
): Promise<Response> {
  let lat = Number.NaN;
  let lon = Number.NaN;
  try {
    const url = new URL(request.url);
    const latRaw = url.searchParams.get('lat');
    const lonRaw = url.searchParams.get('lon');
    if (latRaw == null || lonRaw == null || latRaw.trim() === '' || lonRaw.trim() === '') {
      return json(400, { available: false, reason: 'Weather needs a latitude and longitude.' });
    }
    lat = Number(latRaw);
    lon = Number(lonRaw);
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
  const guards: GuardEnv = readGuardEnv(env);
  const auth = request.headers.get('authorization');
  const tokenState = installTokenState(auth, guards, now);
  if (tokenState === 'expired' || tokenState === 'invalid') {
    return json(401, { available: false, reason: 'Install token expired.' });
  }
  const installId = readInstallToken(auth, guards, now);
  if (!installId) return cachedOrUnavailable(key, now);
  const ipLimit = envInt(guards.WEATHER_RATE_IP, 2400, 1, 20_000);
  const clientLimit = envInt(guards.WEATHER_RATE_CLIENT, 12, 1, 120);
  const globalLimit = envInt(guards.WEATHER_RATE_GLOBAL, 600, 1, 4000);
  if (
    !allowRequest(clientIp(request), WEATHER_IP_HITS, now, ipLimit, 60_000)
    || !allowWindow(`weather-client:${installId}`, now, clientLimit, 60_000)
    || !allowWindow('weather-global', now, globalLimit, 60_000)
  ) {
    return cachedOrUnavailable(key, now);
  }
  if (budget) {
    const blocked = await checkWeatherBudget(budget, request, now);
    if (blocked) return blocked;
  }
  const dailyCap = envInt(guards.WEATHER_DAILY_LOOKUP_CAP, 2000, 0, 200_000);
  if (!reserveDaily('weather-lookup', dailyCap, now)) {
    logCapTrip('weather-lookup', dailyCap);
    return cachedOrUnavailable(key, now);
  }
  try {
    const token = buildWeatherKitJwt(config, Math.floor(now / 1000));
    const headers = { authorization: `Bearer ${token}` };
    const endpoint = `https://weatherkit.apple.com/api/v1/weather/en/${lat}/${lon}?dataSets=currentWeather&timezone=America/Los_Angeles`;
    const [response, attributionResponse] = await Promise.all([
      fetchImpl(endpoint, { headers }),
      fetchImpl('https://weatherkit.apple.com/attribution/en', { headers }).catch(() => null),
    ]);
    if (!response.ok) return json(200, { available: false, reason: 'Weather is unavailable.' });
    let attribution = parseAttribution(null);
    if (attributionResponse && attributionResponse.ok) {
      try {
        attribution = parseAttribution(await attributionResponse.json());
      } catch {
        attribution = parseAttribution(null);
      }
    }
    const parsed = parseWeatherKit(await response.json(), attribution);
    if ('error' in parsed) return json(200, { available: false, reason: 'Weather is unavailable.' });
    const body = JSON.stringify(parsed);
    cache.set(key, { at: now, body });
    return new Response(body, { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  } catch {
    return json(200, { available: false, reason: 'Weather is unavailable.' });
  }
}
