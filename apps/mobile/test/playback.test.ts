import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const speak = vi.fn(async () => {});
const stop = vi.fn();

vi.mock('../src/speech/voice-provider', () => ({
  caddieVoice: () => ({ kind: 'device', speak, stop }),
}));

beforeEach(() => {
  vi.resetModules();
  speak.mockReset();
  stop.mockReset();
  speak.mockResolvedValue(undefined);
  const memory = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memory.set(key, value);
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it('remembers mute and does not speak while muted', async () => {
  const playback = await import('../src/speech/playback');
  expect(playback.playbackState().muted).toBe(false);
  playback.setCaddieMuted(true);
  expect(playback.playbackState().muted).toBe(true);
  expect(await playback.speakCaddie('412 yards. Driver. Wide fairway.')).toBe(false);
  expect(speak).not.toHaveBeenCalled();
  vi.resetModules();
  const again = await import('../src/speech/playback');
  expect(again.playbackState().muted).toBe(true);
});

it('stops speech and reports a plain failure', async () => {
  const playback = await import('../src/speech/playback');
  speak.mockRejectedValueOnce(new Error('no voice'));
  expect(await playback.speakCaddie('148 yards. 7 iron. Green center.')).toBe(false);
  expect(playback.playbackState().error).toBe('Caddie voice could not play.');
  playback.stopCaddieSpeech();
  expect(stop).toHaveBeenCalled();
  expect(playback.playbackState().speaking).toBe(false);
});

it('lets a voice preview speak while the round is muted', async () => {
  const playback = await import('../src/speech/playback');
  playback.setCaddieMuted(true);
  expect(await playback.speakCaddie('Preview.', true)).toBe(true);
  expect(speak.mock.calls[0]?.[0]).toBe('Preview.');
});

it('lets Hear my club pick speak while muted', async () => {
  const playback = await import('../src/speech/playback');
  playback.setCaddieMuted(true);
  expect(await playback.speakCaddie('Hear my club pick.', true)).toBe(true);
  expect(speak.mock.calls[0]?.[0]).toBe('Hear my club pick.');
});

it('keeps a score reaction silent while muted', async () => {
  const playback = await import('../src/speech/playback');
  playback.setCaddieMuted(true);
  expect(await playback.speakCaddieClips(['BIRDIE-0001'], 'Score entered.')).toBe('cancelled');
  expect(speak).not.toHaveBeenCalled();
});

it('does not read clip ids when the fallback line is empty', async () => {
  const playback = await import('../src/speech/playback');
  expect(await playback.speakCaddieClips(['BIRDIE-0001'], '')).toBe('failed');
  expect(speak).not.toHaveBeenCalled();
});
