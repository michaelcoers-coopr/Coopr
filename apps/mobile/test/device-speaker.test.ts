import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as Speech from 'expo-speech';
import { caddieSpeaker, speakSentences } from '../src/speech/tts';

vi.mock('expo-speech', () => ({
  getAvailableVoicesAsync: vi.fn(),
  speak: vi.fn(),
  stop: vi.fn(async () => {}),
}));

function voice(identifier: string, language = 'en-US', quality = 'Enhanced'): Speech.Voice {
  return { identifier, name: identifier, language, quality: quality as Speech.VoiceQuality };
}

const speak = vi.mocked(Speech.speak);
const voices = vi.mocked(Speech.getAvailableVoicesAsync);
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  voices.mockResolvedValue([voice('en-US-local')]);
});
afterEach(() => vi.useRealTimers());

it('selects English iOS Premium even if the engine reports default quality', async () => {
  voices.mockResolvedValue([voice('es-premium', 'es'), voice('Samantha'), voice('com.apple.voice.premium.en-US', 'en-US', 'Default')]);
  const done = caddieSpeaker().speak('Seven iron.');
  await vi.advanceTimersByTimeAsync(0);
  expect(speak.mock.calls[0]?.[1]?.voice).toBe('com.apple.voice.premium.en-US');
  speak.mock.calls[0]?.[1]?.onDone?.();
  await done;
});

it('prefers local Android speech and lets each sentence finish before the next', async () => {
  voices.mockResolvedValue([voice('en-us-x-network'), voice('en-GB-local', 'en-GB'), voice('en-us-x-local')]);
  const done = speakSentences(caddieSpeaker(), ['Carry the creek with a smooth swing.', 'Aim left.'], { stopped: false });
  await vi.advanceTimersByTimeAsync(3000);
  expect(speak).toHaveBeenCalledTimes(1);
  expect(speak.mock.calls[0]?.[1]?.voice).toBe('en-us-x-local');
  speak.mock.calls[0]?.[1]?.onDone?.();
  await vi.advanceTimersByTimeAsync(0);
  expect(speak.mock.calls[1]?.[0]).toBe('Aim left.');
  expect(voices).toHaveBeenCalledTimes(1);
  speak.mock.calls[1]?.[1]?.onDone?.();
  await done;
});

it('falls back once if a downloaded voice disappears', async () => {
  const done = caddieSpeaker().speak('Easy eight.');
  await vi.advanceTimersByTimeAsync(0);
  speak.mock.calls[0]?.[1]?.onError?.(new Error('missing'));
  expect(speak).toHaveBeenCalledTimes(2);
  expect(speak.mock.calls[1]?.[1]?.voice).toBeUndefined();
  speak.mock.calls[1]?.[1]?.onError?.(new Error('unavailable'));
  await expect(done).rejects.toThrow(/could not play|unavailable|speech/i);
  expect(speak).toHaveBeenCalledTimes(2);
});

it('rejects a real speech error and resolves a deliberate stop', async () => {
  const speaker = caddieSpeaker();
  const failed = speaker.speak('Broken.');
  await vi.advanceTimersByTimeAsync(0);
  speak.mock.calls[0]?.[1]?.onStart?.();
  speak.mock.calls[0]?.[1]?.onError?.(new Error('engine'));
  await expect(failed).rejects.toThrow();
  const stopped = speaker.speak('Stop me.');
  await vi.advanceTimersByTimeAsync(0);
  speak.mock.calls.at(-1)?.[1]?.onStart?.();
  speaker.stop();
  speak.mock.calls.at(-1)?.[1]?.onStopped?.();
  await expect(stopped).resolves.toBeUndefined();
});

it('stays silent on a stopped gate and during interrupted discovery', async () => {
  const speaker = caddieSpeaker();
  await speakSentences(speaker, ['Skip.'], { stopped: true });
  expect(voices).not.toHaveBeenCalled();
  const done = speaker.speak('Interrupted.');
  speaker.stop();
  await done;
  await vi.advanceTimersByTimeAsync(1000);
  expect(speak).not.toHaveBeenCalled();
});

it('bounds a stalled lookup and never restarts a sentence that already began', async () => {
  voices.mockReturnValueOnce(new Promise(() => {}));
  const done = caddieSpeaker().speak('Aim right.');
  await vi.advanceTimersByTimeAsync(500);
  expect(speak.mock.calls[0]?.[1]?.voice).toBeUndefined();
  speak.mock.calls[0]?.[1]?.onStart?.();
  speak.mock.calls[0]?.[1]?.onError?.(new Error('interrupted'));
  await expect(done).rejects.toThrow(/interrupted|could not play/);
  expect(speak).toHaveBeenCalledTimes(1);
});

it('speaks golf abbreviations and respects an installed voice and pace',async()=>{
 const {setSpeechOptions}=await import('../src/speech/tts')
 voices.mockResolvedValue([voice('Premium'),voice('Mia')])
 setSpeechOptions('Mia',0.86)
 const done=caddieSpeaker().speak('7i · 145 yd. Wind 6 mph.')
 await vi.advanceTimersByTimeAsync(0)
 expect(speak.mock.calls[0]?.[0]).toBe('7 iron, 145 yards. Wind 6 miles per hour.')
 expect(speak.mock.calls[0]?.[1]).toMatchObject({voice:'Mia',rate:0.86})
 speak.mock.calls[0]?.[1]?.onDone?.()
 await done
 setSpeechOptions('',0.96)
})
