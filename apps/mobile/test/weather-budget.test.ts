import { expect, it, vi } from 'vitest';
import { serveWeather } from '../src/weatherkit';
import { checkWeatherBudget } from '../src/weather-budget';
import { INSTALL_SECRET, installHeaders } from './install-fixture';

it('proves a denied reservation stops upstream work, with no live budget installed', async () => {
  const now = 12345;
  const request = new Request('https://example.org/v1/weather?lat=0&lon=0', { headers: installHeaders(now) });
  const reserve = vi.fn().mockResolvedValueOnce({ allowed: true }).mockResolvedValue({ allowed: false, retrySeconds: 17 });
  expect(await checkWeatherBudget({ reserve }, request, now)).toBeNull();
  const provider = vi.fn();
  const env = { ...Object.fromEntries(['TEAM_ID', 'KEY_ID', 'SERVICE_ID', 'PRIVATE_KEY'].map(k => ['WEATHERKIT_' + k, 'fixture'])), COOPR_INSTALL_SECRET: INSTALL_SECRET };
  const result = await serveWeather(request, env, provider, now, { reserve });
  expect(result.status).toBe(429);
  expect(result.headers.get('retry-after')).toBe('17');
  expect(reserve).toHaveBeenLastCalledWith(request, now);
  expect(provider).not.toHaveBeenCalled();
  reserve.mockRejectedValueOnce(new Error());
  expect((await serveWeather(request, env, provider, now, { reserve })).status).toBe(503);
  expect(provider).not.toHaveBeenCalled();
});
