import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it.each([undefined, '0', 'true', '1'])('matches Metro founder visibility for %s', async flag => {
  vi.stubEnv('EXPO_PUBLIC_FOUNDER_TOOLS', flag);
  vi.resetModules();
  const { FOUNDER_TOOLS_ENABLED } = await import('../src/founder-flag');
  expect(FOUNDER_TOOLS_ENABLED).toBe(flag === '1');
});
