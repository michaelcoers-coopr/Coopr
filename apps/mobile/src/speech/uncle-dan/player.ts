import { Platform } from 'react-native';
import { CLIP_FADE_MS } from './stitcher';
import type { ClipPlayer } from './stitcher';

type StopFn = () => void;

let currentStop: StopFn | null = null;

function fade(audio: HTMLAudioElement, from: number, to: number, ms: number): Promise<void> {
  if (ms <= 0) {
    audio.volume = to;
    return Promise.resolve();
  }
  const start = Date.now();
  audio.volume = from;
  return new Promise((resolve) => {
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / ms);
      audio.volume = from + (to - from) * t;
      if (t < 1) requestAnimationFrame(tick);
      else resolve();
    };
    tick();
  });
}

async function uriFor(id: string): Promise<string | null> {
  const { CLIP_MODULES } = await import('./assets');
  const mod = CLIP_MODULES[id];
  if (mod == null) return null;
  if (typeof mod === 'string') return mod;
  const { Asset } = await import('expo-asset');
  const asset = Asset.fromModule(mod);
  await asset.downloadAsync();
  return asset.localUri ?? asset.uri ?? null;
}

async function playWeb(id: string, onStart?: () => void): Promise<void> {
  const uri = await uriFor(id);
  if (!uri) throw new Error('Clip missing: ' + id);
  const audio = new Audio(uri);
  audio.preload = 'auto';
  audio.volume = 0;
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      currentStop = null;
      if (error) reject(error);
      else resolve();
    };
    currentStop = () => {
      try {
        audio.pause();
      } catch {
        /* The next line can still start. */
      }
      finish();
    };
    audio.onended = () => {
      void fade(audio, audio.volume, 0, CLIP_FADE_MS).finally(() => finish());
    };
    audio.onerror = () => finish(new Error('Clip could not play.'));
    const startPlay = () =>
      audio
        .play()
        .then(() => {
          onStart?.();
          return fade(audio, 0, 1, CLIP_FADE_MS);
        })
        .catch((error) => {
          const blocked = error instanceof Error && /not allowed|interact/i.test(error.message + error.name);
          if (blocked && typeof window !== 'undefined') {
            const retry = () => {
              window.removeEventListener('pointerdown', retry);
              void startPlay();
            };
            window.addEventListener('pointerdown', retry, { once: true });
            return;
          }
          finish(error instanceof Error ? error : new Error('Clip could not play.'));
        });
    void startPlay();
  });
}

/** Web plays bundled MP3s. Native falls back until a native audio module is approved. */
export function uncleDanPlayer(): ClipPlayer {
  return {
    async play(id, onStart) {
      if (Platform.OS === 'web' && typeof Audio !== 'undefined') {
        await playWeb(id, onStart);
        return;
      }
      throw new Error('Recorded clips need a native audio module on this device.');
    },
    stop() {
      currentStop?.();
      currentStop = null;
    },
  };
}

export function stopUncleDanPlayback(): void {
  currentStop?.();
  currentStop = null;
}
