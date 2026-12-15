import { useEffect, useState, useRef } from 'react';
import { View, Text, Pressable } from 'react-native';
import * as Speech from 'expo-speech';
import { deviceSpeaker, localEnglish, speechOptions, setSpeechOptions } from './tts';

export function VoiceOptions() {
  const [expanded, open] = useState(false);
  const [voices, list] = useState<Speech.Voice[]>([]);
  const [{ choice, pace }, update] = useState(speechOptions);
  const speaker = useRef(deviceSpeaker());
  const turn = useRef(0);
  const [playing, play] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    let active = true;
    const sample = speaker.current;
    void Speech.getAvailableVoicesAsync()
      .then((values) => {
        if (active) list(values.filter(localEnglish));
      })
      .catch(() => {});
    return () => {
      active = false;
      turn.current++;
      sample.stop();
    };
  }, [expanded]);
  function preview(id: string, rate: number) {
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
        <Text style={{ color: '#C3F65A', fontWeight: '800', fontSize: 16 }}>
          Caddie voice · {expanded ? 'Close' : 'Listen & choose'}
        </Text>
      </Pressable>
      {expanded && (
        <>
          <Text style={{ color: 'white' }}>
            {voices[i]?.name ?? 'Automatic'} · {voices[i]?.language ?? 'Best available English voice'}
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
          <Text style={{ color: 'white' }}>
            Uses installed voices for this session. Download an enhanced English voice in your phone settings for
            more choices.
          </Text>
        </>
      )}
    </View>
  );
}
