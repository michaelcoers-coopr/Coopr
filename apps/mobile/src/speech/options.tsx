import { useEffect, useState, useRef } from 'react';
import { View, Text, Pressable } from 'react-native';
import * as Speech from 'expo-speech';
import { deviceSpeaker, localEnglish, speechOptions, setSpeechOptions, saveSpeechOptions } from './tts';

function rankVoice(voice: Speech.Voice) {
  const label = (voice.identifier + ' ' + voice.name).toLowerCase();
  if (/premium/.test(label)) return 3;
  if (/natural|enhanced/.test(label) || voice.quality === 'Enhanced') return 2;
  return 1;
}

export function VoiceOptions() {
  const [expanded, open] = useState(false);
  const [voices, list] = useState<Speech.Voice[]>([]);
  const [{ choice, pace }, update] = useState(speechOptions);
  const speaker = useRef(deviceSpeaker());
  const turn = useRef(0);
  const [notice, notify] = useState('');
  function persist(reset: boolean) {
    const ok = saveSpeechOptions(reset);
    if (ok && reset) {
      speaker.current.stop();
      update(speechOptions());
    }
    notify(
      ok
        ? reset
          ? 'Automatic voice and normal pace restored.'
          : 'Saved on this device.'
        : 'Could not update the saved voice. Try again.',
    );
  }
  const [playing, play] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    let active = true;
    const sample = speaker.current;
    void Speech.getAvailableVoicesAsync()
      .then((values) => {
        if (active) {
          const local = values.filter(localEnglish);
          local.sort((a, b) => rankVoice(b) - rankVoice(a) || a.name.localeCompare(b.name));
          list(local);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      turn.current++;
      sample.stop();
    };
  }, [expanded]);
  function preview(id: string, rate: number) {
    notify('');
    setSpeechOptions(id, rate);
    update(speechOptions());
    const token = ++turn.current;
    play(true);
    void speaker.current
      .speak("You've got 145 yards. I'd take a smooth 7 iron and aim for the middle.")
      .then(() => {
        if (token === turn.current) play(false);
      });
  }
  const i = voices.findIndex((v) => v.identifier === choice);
  return (
    <View style={{ gap: 8, padding: 10, borderRadius: 14, backgroundColor: '#193550' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={{ minHeight: 44, justifyContent: 'center' }}
        onPress={() => {
          play(false);
          open(!expanded);
        }}
      >
        <Text style={{ color: '#C3F65A', fontWeight: '800', fontSize: 17 }}>
          Caddie voice · {expanded ? 'Close' : 'Listen & choose'}
        </Text>
      </Pressable>
      {expanded && (
        <>
          <Text style={{ color: 'white' }}>
            {voices[i]?.name ?? 'Automatic'} · {voices[i]?.language ?? 'Best available English voice'}
            {voices[i] ? ' · ' + (rankVoice(voices[i]!) >= 3 ? 'Premium' : rankVoice(voices[i]!) >= 2 ? 'Enhanced' : 'Standard') : ''}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {['Next voice', playing ? 'Stop' : 'Listen'].map((label, k) => (
              <Pressable
                key={k}
                accessibilityRole="button"
                disabled={!k && !voices.length}
                style={{
                  minHeight: 46,
                  flex: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: '#294961',
                  borderRadius: 10,
                }}
                onPress={() => {
                  if (!k) preview(voices[i + 1]?.identifier ?? '', pace);
                  else if (playing) speaker.current.stop();
                  else preview(choice, pace);
                }}
              >
                <Text style={{ color: 'white', fontWeight: '700' }}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row' }}>
            {[0.86, 0.96, 1.06].map((rate, j) => (
              <Pressable
                key={rate}
                accessibilityRole="button"
                accessibilityState={{ selected: rate === pace }}
                onPress={() => preview(choice, rate)}
                style={{ minHeight: 44, flex: 1, justifyContent: 'center', alignItems: 'center' }}
              >
                <Text style={{ color: rate === pace ? '#C3F65A' : 'white' }}>
                  {['Relaxed', 'Normal', 'Brisk'][j]}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {['Save voice & pace', 'Reset voice'].map((label, index) => (
              <Pressable
                key={label}
                accessibilityRole="button"
                onPress={() => persist(index === 1)}
                style={{
                  minHeight: 46,
                  paddingHorizontal: 12,
                  borderRadius: 12,
                  justifyContent: 'center',
                  backgroundColor: index ? '#294961' : '#C3F65A',
                }}
              >
                <Text style={{ fontWeight: '700', color: index ? 'white' : '#0B1F3A' }}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <Text accessibilityLiveRegion="polite" style={{ color: 'white' }}>
            {notice || 'Best installed voices are listed first. Preview one, then save it. Reset returns to automatic.'}
          </Text>
        </>
      )}
    </View>
  );
}
