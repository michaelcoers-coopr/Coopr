/** Playback callers use this. A later clip pack can replace the phone voice here. */
export interface CaddieVoiceProvider {
  readonly kind: 'device' | 'clips';
  speak(text: string, onStart?: () => void): Promise<void>;
  stop(): void;
}

export function deviceVoiceProvider(): CaddieVoiceProvider {
  let speaker: { speak(text: string, onStart?: () => void): Promise<void>; stop(): void } | null = null;
  const load = async () => {
    const { caddieSpeaker } = await import('./tts');
    const base = caddieSpeaker('device');
    speaker ??= {
      speak: (text, onStart) => base.speak(text, onStart),
      stop: () => base.stop(),
    };
    return speaker;
  };
  return {
    kind: 'device',
    async speak(text, onStart) {
      const voice = await load();
      await voice.speak(text, onStart);
    },
    stop() {
      if (speaker) speaker.stop();
      else void load().then((voice) => voice.stop());
    },
  };
}

/** Slot for recorded lines. It does not speak until those clips are in the app. */
export function clipVoiceProvider(): CaddieVoiceProvider {
  return {
    kind: 'clips',
    speak() {
      return Promise.reject(new Error('Recorded caddie clips are not in this build.'));
    },
    stop() {},
  };
}

let current: CaddieVoiceProvider = deviceVoiceProvider();

export function caddieVoice(): CaddieVoiceProvider {
  return current;
}

export function setCaddieVoice(provider: CaddieVoiceProvider): void {
  current.stop();
  current = provider;
}
