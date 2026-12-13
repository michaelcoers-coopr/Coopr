import * as Speech from 'expo-speech';

/** Device speech now. ElevenLabs is a later voice behind the same calls. */
export interface CaddieSpeaker {
  readonly kind: 'device' | 'elevenlabs';
  speak(sentence: string): Promise<void>;
  stop(): void;
}

// Expo reports iOS Premium as Default. Check the identifier too. Android
// engines can advertise network voices alongside downloaded ones.
function preferredVoice(voices: Speech.Voice[]): Speech.Voice | undefined {
  let best: Speech.Voice | undefined;
  let bestScore = 0;
  for (const voice of voices) {
    const label = (voice.identifier + ' ' + voice.name).toLowerCase();
    if (!voice.identifier || !/^en([-_]|$)/i.test(voice.language)) continue;
    if (/network|online|remote|cloud|novelty|compact/.test(label) || ('localService' in voice && !voice.localService)) continue;
    const quality = /premium/.test(label) ? 3 : /natural|enhanced/.test(label) || voice.quality === 'Enhanced' ? 2 : 0;
    if (!quality) continue; // Preserve the system default when there's no clear upgrade.
    const score = quality * 2 + Number(/^en[-_]US/i.test(voice.language));
    if (score > bestScore) {
      bestScore = score;
      best = voice;
    }
  }
  return best;
}

async function discoverVoice(): Promise<Speech.Voice | undefined> {
  let timer: number | undefined;
  try {
    return await Promise.race([
      Speech.getAvailableVoicesAsync().then(preferredVoice),
      new Promise<undefined>((resolve) => { timer = setTimeout(resolve, 500); }),
    ]);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

export function deviceSpeaker(): CaddieSpeaker {
  let selection: Promise<Speech.Voice | undefined> | undefined;
  let cancel: (() => void) | undefined;
  function stop() {
    cancel?.();
    try {
      void Speech.stop().catch(() => {});
    } catch {
      // Web can lack a voice. The words stay on screen.
    }
  }
  return {
    kind: 'device',
    speak(sentence) {
      stop();
      return new Promise<void>((resolve) => {
        // A fixed 1.4 second deadline cut off longer sentences mid-thought.
        // Only advance early if the engine confirms completion or cancellation.
        const deadline = Math.min(60000, 4000 + sentence.trim().split(/\s+/).length * 650);
        const finish = () => {
          if (cancel !== finish) return;
          cancel = undefined;
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(stop, deadline);
        cancel = finish;
        function play(voice?: Speech.Voice) {
          if (cancel !== finish) return;
          let started = false;
          let failed = false;
          const onError = () => {
            if (failed || cancel !== finish) return;
            failed = true;
            if (voice && !started) {
              selection = Promise.resolve(undefined);
              play();
            } else {
              finish();
            }
          };
          try {
            Speech.speak(sentence, {
              language: voice?.language ?? 'en-US',
              voice: voice?.identifier,
              rate: 0.96,
              onStart: () => { started = true; },
              onDone: () => { if (!failed) finish(); },
              onStopped: () => { if (!failed) finish(); },
              onError,
            });
          } catch {
            onError();
          }
        }
        selection ??= discoverVoice();
        void selection.then(play);
      });
    },
    stop,
  };
}

/** Slot for a later ElevenLabs voice. It does not speak and does not pretend to. */
export function elevenLabsSpeaker(): CaddieSpeaker {
  return {
    kind: 'elevenlabs',
    speak() {
      return Promise.reject(new Error('ElevenLabs voice is not connected.'));
    },
    stop() {},
  };
}

export function caddieSpeaker(kind: 'device' | 'elevenlabs' = 'device'): CaddieSpeaker {
  return kind === 'elevenlabs' ? elevenLabsSpeaker() : deviceSpeaker();
}

/** Speak each sentence, and stop at the first barge-in. */
export async function speakSentences(speaker: CaddieSpeaker, sentences: readonly string[], gate: { stopped: boolean }): Promise<void> {
  for (const sentence of sentences) {
    if (gate.stopped) {
      speaker.stop();
      return;
    }
    try {
      await speaker.speak(sentence);
    } catch {
      speaker.stop();
      return;
    }
    if (gate.stopped) {
      speaker.stop();
      return;
    }
  }
}
