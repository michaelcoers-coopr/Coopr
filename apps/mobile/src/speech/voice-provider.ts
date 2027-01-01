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

/** Recorded Uncle Dan lines. Ask answers stay on the device voice. Missing clips fall back. */
export function clipVoiceProvider(): CaddieVoiceProvider {
  let clips: CaddieVoiceProvider | null = null;
  const load = async () => {
    const { uncleDanVoiceProvider } = await import('./uncle-dan/provider');
    clips ??= uncleDanVoiceProvider();
    return clips;
  };
  return {
    kind: 'clips',
    async speak(text, onStart) {
      const voice = await load();
      await voice.speak(text, onStart);
    },
    stop() {
      if (clips) clips.stop();
      else void load().then((voice) => voice.stop());
    },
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

export function applyCaddieTalkVoice(mode: 'full' | 'calls' | 'off'): void {
  setCaddieVoice(mode === 'off' ? deviceVoiceProvider() : clipVoiceProvider());
}
