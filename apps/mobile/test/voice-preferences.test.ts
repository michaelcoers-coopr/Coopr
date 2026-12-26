import { afterEach, expect, it, vi } from 'vitest';
vi.mock('expo-speech', () => ({}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});
it('keeps only explicitly saved settings across a restart and resets locally', async () => {
  let raw: string | null = null;
  vi.stubGlobal('localStorage', {
    getItem: () => raw,
    setItem: (_: string, s: string) => {
      raw = s;
    },
    removeItem: () => {
      raw = null;
    },
  });
  const first = await import('../src/speech/tts');
  first.setSpeechOptions('Voice1', 0.86);
  expect(raw).toBeNull();
  expect(first.saveSpeechOptions()).toBe(true);
  first.setSpeechOptions('Voice2', 1.06);
  vi.resetModules();
  const next = await import('../src/speech/tts');
  expect(next.speechOptions()).toEqual({ choice: 'Voice1', pace: 0.86 });
  expect(next.saveSpeechOptions(true)).toBe(true);
  expect(next.speechOptions()).toEqual({ choice: '', pace: 0.96 });
  expect(raw).toBeNull();
});
it('bounds stored settings and handles blocked device storage', async () => {
  vi.stubGlobal('localStorage', {
    getItem: () => '{"choice":"invalid","pace":100}',
    setItem: () => {
      throw new Error('storage');
    },
  });
  const speech = await import('../src/speech/tts');
  expect(speech.speechOptions()).toEqual({ choice: '', pace: 0.96 });
  expect(speech.saveSpeechOptions()).toBe(false);
  expect(speech.spokenGolf('4H · 165–178 yd. GW, LW, 3W.')).toBe(
    '4 hybrid, 165 to 178 yards. gap wedge, lob wedge, 3 wood.',
  );
});
