import { it, expect } from 'vitest';
import { routeEnds } from '@coopr/course';
import { advanceDetector } from '../src/hole/advance';
import { observation, windLabel } from '../src/station-weather';
it('advances once only after visiting the green, scoring and staying at the next tee', () => {
  const detect = advanceDetector('auburn', 1);
  const a = routeEnds('auburn', 1)!.green,
    b = routeEnds('auburn', 2)!.tee;
  expect(detect(b, 1000, true)).toBe(false);
  expect(detect(b, 6100, true)).toBe(false);
  expect(detect(a, 9000, false)).toBe(false);
  expect(detect(b, 14000, false)).toBe(false);
  expect(detect(b, 19000, true)).toBe(false);
  expect(detect(null, null, true)).toBe(false);
  expect(detect(b, 25000, true)).toBe(false);
  expect(detect(b, 30200, true)).toBe(true);
  expect(detect(b, 36100, true)).toBe(false);
  expect(advanceDetector('high-cedars', 18)(b, 30200, true)).toBe(false);
});
it('rejects stale, missing, bad and mismatched observations and converts NWS units', () => {
  const now = Date.now();
  const p = {
    station: 'https://api.weather.gov/stations/KPLU',
    timestamp: new Date(now).toISOString(),
    temperature: { unitCode: 'wmoUnit:degC', value: 10 },
    windSpeed: { unitCode: 'wmoUnit:km_h-1', value: 16 },
    windDirection: { unitCode: 'wmoUnit:degree_(angle)', value: 315 },
  };
  const sky = observation({ properties: p }, 'KPLU', now)!;
  expect(sky.temperatureF).toBe(50);
  expect(windLabel(sky)).toBe('10 mph NW');
  expect(observation({ properties: p }, 'KSEA', now)).toBeNull();
  expect(observation({ properties: p }, 'KPLU', now + 91 * 60000)).toBeNull();
  expect(observation({ properties: { ...p, windSpeed: null } }, 'KPLU', now)).toBeNull();
  expect(
    observation({ properties: { ...p, temperature: { ...p.temperature, qualityControl: 'Z' } } }, 'KPLU', now),
  ).toBeNull();
});
