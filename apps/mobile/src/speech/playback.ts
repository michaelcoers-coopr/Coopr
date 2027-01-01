import { muteStore } from './mute-store';
import { caddieVoice } from './voice-provider';
import { queueClipUtterance } from './uncle-dan/queue';
import { cancelClipSequence } from './uncle-dan/stitcher';

export const SPEAK_FAILED = 'Caddie voice could not play.';

type Listener = () => void;

export type SpeakOutcome = 'finished' | 'cancelled' | 'failed';

let muted = false;
let loaded = false;
let speaking = false;
let started = false;
let golferSpeaking = false;
let golferStarted = false;
let error: string | null = null;
let turn = 0;
const listeners = new Set<Listener>();

function emit() {
  for (const listener of listeners) listener();
}

function loadMute() {
  if (loaded) return muted;
  loaded = true;
  try {
    muted = muteStore.read() === '1';
  } catch {
    muted = false;
  }
  return muted;
}

export function subscribePlayback(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function playbackState() {
  return { muted: loadMute(), speaking, error };
}

export function setCaddieMuted(on: boolean): boolean {
  loadMute();
  muted = on;
  try {
    muteStore.write(on ? '1' : '0');
  } catch {
    /* Mute still applies for this session. */
  }
  if (on) stopCaddieSpeech();
  else emit();
  return muted;
}

export function speechDidStart(): boolean {
  return started;
}

export function golferLinePlaying(): boolean {
  return golferSpeaking;
}

export function golferLineStarted(): boolean {
  return golferStarted;
}

export function stopCaddieSpeech(): void {
  turn += 1;
  speaking = false;
  started = false;
  golferSpeaking = false;
  golferStarted = false;
  try {
    caddieVoice().stop();
  } catch {
    /* The hole can continue without speech. */
  }
  cancelClipSequence();
  void import('./uncle-dan/player').then((mod) => mod.stopUncleDanPlayback()).catch(() => undefined);
  emit();
}

export async function speakCaddie(text: string, allowMuted = false): Promise<boolean> {
  return (await speakCaddieOutcome(text, allowMuted)) === 'finished';
}

export async function speakCaddieClips(
  clipIds: readonly string[],
  fallbackText: string,
  allowMuted = false,
): Promise<SpeakOutcome> {
  const line = fallbackText.trim();
  if (!clipIds.length && !line) return 'failed';
  if (!allowMuted && loadMute()) return 'cancelled';
  const nativeRuntime = typeof navigator !== 'undefined' && (navigator as { product?: string }).product === 'ReactNative';
  const canPlayClips = clipIds.length > 0 && (typeof Audio !== 'undefined' || nativeRuntime);
  if (canPlayClips) {
    const ticket = ++turn;
    speaking = true;
    started = false;
    golferSpeaking = allowMuted;
    golferStarted = false;
    emit();
    try {
      caddieVoice().stop();
      cancelClipSequence();
      const { stitchClips } = await import('./uncle-dan/stitcher');
      const { uncleDanPlayer } = await import('./uncle-dan/player');
      if (ticket !== turn) return 'cancelled';
      await stitchClips(
        clipIds,
        uncleDanPlayer(),
        () => {
          if (ticket !== turn) return;
          started = true;
          if (allowMuted) golferStarted = true;
          error = null;
          emit();
        },
        undefined,
        undefined,
        () => ticket !== turn,
      );
      if (ticket !== turn) return 'cancelled';
      speaking = false;
      golferSpeaking = false;
      if (started) error = null;
      emit();
      return 'finished';
    } catch {
      if (ticket !== turn) return 'cancelled';
      /* Fall through to the device voice only when there is a spoken line. */
    }
  }
  if (!line) return 'failed';
  queueClipUtterance({ clipIds: [...clipIds], fallbackText: line });
  return speakCaddieOutcome(line, allowMuted);
}

export async function speakCaddieOutcome(text: string, allowMuted = false): Promise<SpeakOutcome> {
  const line = text.trim();
  if (!line) return 'failed';
  if (!allowMuted && loadMute()) return 'cancelled';
  const ticket = ++turn;
  speaking = true;
  started = false;
  golferSpeaking = allowMuted;
  golferStarted = false;
  emit();
  try {
    caddieVoice().stop();
    await caddieVoice().speak(line, () => {
      if (ticket !== turn) return;
      started = true;
      if (allowMuted) golferStarted = true;
      error = null;
      emit();
    });
    if (ticket !== turn) return 'cancelled';
    speaking = false;
    golferSpeaking = false;
    if (started) error = null;
    emit();
    return 'finished';
  } catch {
    if (ticket !== turn) return 'cancelled';
    speaking = false;
    golferSpeaking = false;
    error = SPEAK_FAILED;
    emit();
    return 'failed';
  }
}

export function markSpeechFailed(): void {
  speaking = false;
  error = SPEAK_FAILED;
  emit();
}

export function clearSpeechError(): void {
  if (!error) return;
  error = null;
  emit();
}
