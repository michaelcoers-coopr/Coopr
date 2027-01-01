import { Platform } from 'react-native';
import { CLIP_FADE_MS } from './stitcher';
import type { ClipPlayer } from './stitcher';

type StopFn = () => void;

let currentStop: StopFn | null = null;
let nativeReady = false;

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

async function moduleFor(id: string): Promise<number | string | null> {
  const { CLIP_MODULES } = await import('./assets');
  return CLIP_MODULES[id] ?? null;
}

async function uriFor(id: string): Promise<string | null> {
  const mod = await moduleFor(id);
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
    audio.onended = () => {
      void fade(audio, audio.volume, 0, CLIP_FADE_MS).finally(() => finish());
    };
    audio.onerror = () => finish(new Error('Clip could not play.'));
    let retry: (() => void) | null = null;
    currentStop = () => {
      if (retry && typeof window !== 'undefined') window.removeEventListener('pointerdown', retry);
      retry = null;
      try {
        audio.pause();
      } catch {
        /* The sequence is already stopping. */
      }
      finish(new Error('Clip playback cancelled.'));
    };
    const startPlay = () =>
      audio
        .play()
        .then(() => {
          onStart?.();
          return fade(audio, 0, 1, CLIP_FADE_MS);
        })
        .catch((error) => {
          const blocked = error instanceof Error && /not allowed|interact/i.test(error.message + error.name);
          if (blocked && typeof window !== 'undefined' && !settled) {
            retry = () => {
              window.removeEventListener('pointerdown', retry!);
              retry = null;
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

async function playNative(id: string, onStart?: () => void): Promise<void> {
  const source = await moduleFor(id);
  if (source == null) throw new Error('Clip missing: ' + id);
  const { createAudioPlayer, setAudioModeAsync } = await import('expo-audio');
  if (!nativeReady) {
    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      allowsRecording: false,
    });
    nativeReady = true;
  }
  const player = createAudioPlayer(source);
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      currentStop = null;
      try {
        player.release();
      } catch {
        /* The next clip can still start. */
      }
      if (error) reject(error);
      else resolve();
    };
    currentStop = () => {
      try {
        player.pause();
      } catch {
        /* The sequence is already stopping. */
      }
      finish(new Error('Clip playback cancelled.'));
    };
    const sub = player.addListener('playbackStatusUpdate', (status) => {
      if (status.error) {
        sub.remove();
        finish(new Error(status.error));
        return;
      }
      if (status.playing) onStart?.();
      if (status.didJustFinish) {
        sub.remove();
        finish();
      }
    });
    try {
      player.play();
    } catch (error) {
      sub.remove();
      finish(error instanceof Error ? error : new Error('Clip could not play.'));
    }
  });
}

/** Web uses HTML Audio. Native uses expo-audio. A missing module falls back upstream. */
export function uncleDanPlayer(): ClipPlayer {
  return {
    async play(id, onStart) {
      if (Platform.OS === 'web' && typeof Audio !== 'undefined') {
        await playWeb(id, onStart);
        return;
      }
      await playNative(id, onStart);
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
