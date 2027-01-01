import type { CaddieVoiceProvider } from '../voice-provider';
import { stitchClips } from './stitcher';
import { stopUncleDanPlayback, uncleDanPlayer } from './player';
import { missingClips } from './planner';
import { clearClipUtterance, takeClipUtterance } from './queue';

/** Recorded Uncle Dan lines. Ask answers stay on the device voice. Missing clips fall back. */
export function uncleDanVoiceProvider(): CaddieVoiceProvider {
  const player = uncleDanPlayer();
  let fallbackSpeak: ((text: string, onStart?: () => void) => Promise<void>) | null = null;
  let fallbackStop: (() => void) | null = null;
  const loadFallback = async () => {
    const { caddieSpeaker } = await import('../tts');
    const base = caddieSpeaker('device');
    fallbackSpeak ??= (text, onStart) => base.speak(text, onStart);
    fallbackStop ??= () => base.stop();
    return { speak: fallbackSpeak, stop: fallbackStop };
  };
  return {
    kind: 'clips',
    async speak(text, onStart) {
      const queued = takeClipUtterance();
      const canPlayClips =
        typeof Audio !== 'undefined' && queued?.clipIds.length && missingClips(queued.clipIds).length === 0;
      if (canPlayClips && queued) {
        try {
          await stitchClips(queued.clipIds, player, onStart);
          return;
        } catch {
          player.stop();
        }
      }
      const fallback = await loadFallback();
      await fallback.speak(queued?.fallbackText || text, onStart);
    },
    stop() {
      clearClipUtterance();
      stopUncleDanPlayback();
      player.stop();
      fallbackStop?.();
    },
  };
}
