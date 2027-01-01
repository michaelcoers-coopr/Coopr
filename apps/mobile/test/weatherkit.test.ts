import { createVerify, generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  buildWeatherKitJwt,
  celsiusToFahrenheit,
  clearWeatherCache,
  decodeJwtPart,
  kilometersPerHourToMph,
  millimetersPerHourToInches,
  parseWeatherKit,
  readWeatherKitConfig,
  serveWeather,
  WEATHERKIT_LEGAL_URL,
} from '../src/weatherkit';
import { INSTALL_SECRET, installHeaders } from './install-fixture';

describe('WeatherKit units', () => {
  it('converts Celsius, kilometers per hour, and millimeters per hour', () => {
    expect(celsiusToFahrenheit(0)).toBe(32);
    expect(celsiusToFahrenheit(20)).toBe(68);
    expect(kilometersPerHourToMph(10)).toBe(6.2);
    expect(millimetersPerHourToInches(25.4)).toBe(1);
    expect(millimetersPerHourToInches(0)).toBe(0);
  });

  it('reads a WeatherKit current observation into those units', () => {
    const sky = parseWeatherKit({
      currentWeather: {
        temperature: 10,
        windSpeed: 16,
        windGust: 20,
        windDirection: 220,
        precipitationIntensity: 2.54,
        conditionCode: 'Rain',
      },
    });
    expect(sky).toMatchObject({
      available: true,
      temperatureF: 50,
      windMph: 9.9,
      windGustMph: 12.4,
      windFromDeg: 220,
      precipInPerHour: 0.1,
      attribution: { name: 'Apple Weather', legalUrl: WEATHERKIT_LEGAL_URL },
    });
  });
});

describe('WeatherKit JWT', () => {
  it('signs an ES256 token with a throwaway key and the Apple header claims', () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const config = readWeatherKitConfig({
      WEATHERKIT_KEY_ID: 'TESTKEY123',
      WEATHERKIT_TEAM_ID: 'TEAMID1234',
      WEATHERKIT_SERVICE_ID: 'app.coopr.weather',
      WEATHERKIT_PRIVATE_KEY: pem,
    });
    expect(config).toBeTruthy();
    const now = 1_700_000_000;
    const token = buildWeatherKitJwt(config!, now);
    const header = decodeJwtPart(token, 0);
    const claims = decodeJwtPart(token, 1);
    expect(header.alg).toBe('ES256');
    expect(header.kid).toBe('TESTKEY123');
    expect(header.id).toBe('TEAMID1234.app.coopr.weather');
    expect(claims.iss).toBe('TEAMID1234');
    expect(claims.sub).toBe('app.coopr.weather');
    expect(claims.iat).toBe(now);
    expect(claims.exp).toBe(now + 600);
    const [h, p, sig] = token.split('.');
    const verify = createVerify('SHA256');
    verify.update(`${h}.${p}`);
    verify.end();
    expect(verify.verify({ key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig!, 'base64url'))).toBe(true);
    expect(readWeatherKitConfig({ WEATHERKIT_KEY_ID: 'x' })).toBeNull();
  });
});

describe('WeatherKit route', () => {
  it('stays quiet when the key is missing and caches a good read', async () => {
    clearWeatherCache();
    const missing = await serveWeather(new Request('https://coopr.example/v1/weather?lat=47.3226&lon=-122.2023'), {});
    expect(await missing.json()).toEqual({ available: false, reason: 'WeatherKit is not configured.' });

    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const env = {
      WEATHERKIT_KEY_ID: 'TESTKEY123',
      WEATHERKIT_TEAM_ID: 'TEAMID1234',
      WEATHERKIT_SERVICE_ID: 'app.coopr.weather',
      WEATHERKIT_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      COOPR_INSTALL_SECRET: INSTALL_SECRET,
    };
    let calls = 0;
    const fetchImpl: typeof fetch = async (input, init) => {
      calls += 1;
      const target = String(input);
      const header = new Headers(init?.headers);
      expect(header.get('authorization')?.startsWith('Bearer ')).toBe(true);
      if (target.includes('/attribution/')) {
        return new Response(
          JSON.stringify({
            'logoDark@2x': 'https://weatherkit.apple.com/assets/logo-dark@2x.png',
            legalPage: 'https://weatherkit.apple.com/legal-attribution.html',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      expect(target).toContain('https://weatherkit.apple.com/api/v1/weather/en/47.3226/-122.2023');
      expect(target).toContain('dataSets=currentWeather');
      expect(target).not.toContain('forecastHourly');
      expect(target).toContain('timezone=America/Los_Angeles');
      return new Response(
        JSON.stringify({ currentWeather: { temperature: 0, windSpeed: 0, windGust: 10, windDirection: 180, precipitationIntensity: 0, conditionCode: 'Clear' } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };
    const first = await serveWeather(new Request('https://coopr.example/v1/weather?lat=47.3226&lon=-122.2023', { headers: installHeaders(1_000) }), env, fetchImpl, 1_000);
    const body = await first.json();
    expect(body.temperatureF).toBe(32);
    expect(body.windGustMph).toBe(6.2);
    expect(body.attribution.legalUrl).toBe(WEATHERKIT_LEGAL_URL);
    expect(body.attribution.logoDarkUrl).toContain('logo-dark');
    const blank = await serveWeather(new Request('https://coopr.example/v1/weather', { headers: installHeaders(9_000) }), env, fetchImpl, 9_000);
    expect(blank.status).toBe(400);
    const second = await serveWeather(new Request('https://coopr.example/v1/weather?lat=47.323&lon=-122.202', { headers: installHeaders(1_000) }), env, fetchImpl, 1_000);
    expect(second.status).toBe(200);
    expect(calls).toBe(2);
    clearWeatherCache();
  });

  it('does not invent a sky when WeatherKit fails', async () => {
    clearWeatherCache();
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const env = {
      WEATHERKIT_KEY_ID: 'TESTKEY123',
      WEATHERKIT_TEAM_ID: 'TEAMID1234',
      WEATHERKIT_SERVICE_ID: 'app.coopr.weather',
      WEATHERKIT_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      COOPR_INSTALL_SECRET: INSTALL_SECRET,
    };
    const failed = await serveWeather(
      new Request('https://coopr.example/v1/weather?lat=47.32&lon=-122.2', { headers: installHeaders(5_000) }),
      env,
      async () => new Response('nope', { status: 401 }),
      5_000,
    );
    expect(await failed.json()).toEqual({ available: false, reason: 'Weather is unavailable.' });
  });
});
