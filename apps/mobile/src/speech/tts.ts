import * as Speech from 'expo-speech';

/** Device speech now. ElevenLabs is a later voice behind the same calls. */
export interface CaddieSpeaker {
  readonly kind: 'device' | 'elevenlabs';
  speak(sentence: string): Promise<void>;
  stop(): void;
}

// Expo reports iOS Premium as Default. Check the identifier too. Android
// engines can advertise network voices alongside downloaded ones.
let choice = '';
let pace=0.96;
export function setSpeechOptions(voice:string,rate:number){
  choice=voice;
  pace=[0.86,0.96,1.06].includes(rate)?rate:0.96;
}
export const speechOptions=()=>({choice,pace})
export function localEnglish(voice:Speech.Voice){
 const label=(voice.identifier+' '+voice.name).toLowerCase()
 return !!voice.identifier&&/^en([-_]|$)/i.test(voice.language)&&!(/network|online|remote|cloud|novelty/.test(label)||('localService' in voice&&!voice.localService))
}
export function spokenGolf(text:string){
 return text.replace(/\b(\d)\s*[-]?i\b/gi,'$1 iron').replace(/\b(\d)w\b/gi,'$1 wood')
 .replace(/\bPW\b/g,'pitching wedge').replace(/\bSW\b/g,'sand wedge').replace(/\byds?\b/gi,'yards').replace(/\bmph\b/gi,'miles per hour').replace(/\s*·\s*/g,', ')
}
function preferredVoice(voices: Speech.Voice[]): Speech.Voice | undefined {
  const selected=voices.find(v=>choice===v.identifier&&localEnglish(v))
  if(selected)return selected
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
  let lastChoice=choice;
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
            Speech.speak(spokenGolf(sentence), {
              language: voice?.language ?? 'en-US',
              voice: voice?.identifier,
              rate: pace,
              onStart: () => { started = true; },
              onDone: () => { if (!failed) finish(); },
              onStopped: () => { if (!failed) finish(); },
              onError,
            });
          } catch {
            onError();
          }
        }
        if(lastChoice!==choice){selection=undefined;lastChoice=choice}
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
