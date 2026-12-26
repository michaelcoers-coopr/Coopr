import { createContext, useContext, useCallback, useRef, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { type CaddieDecision } from '@coopr/engine';
import { clubCall } from './club-call';
import type { CaddieSpeaker } from './speech/tts';

export const SpokenAside = createContext('');

export function ListenToPick({ decision }: { decision: CaddieDecision }) {
  const [playing, setPlaying] = useState(false);
  const voice = useRef<CaddieSpeaker | null>(null);
  const turn = useRef(0);
  const aside = useContext(SpokenAside);
  const advice = clubCall(decision);
  const line = advice && aside ? advice + ' ' + aside : advice;
  useFocusEffect(
    useCallback(() => {
      setPlaying(false);
      return () => {
        voice.current?.stop();
        turn.current++;
      };
    }, [decision.id, voice, line]),
  );
  if (!line) return null;
  async function play(text: string) {
    if (playing) {
      turn.current++;
      voice.current?.stop();
      setPlaying(false);
      return;
    }
    const ticket = ++turn.current;
    setPlaying(true);
    try {
      const { deviceSpeaker } = await import('./speech/tts');
      if (turn.current !== ticket) return;
      voice.current ??= deviceSpeaker();
      await voice.current.speak(text);
    } catch {
      // The visual decision is still available if device speech is unavailable.
    } finally {
      if (ticket === turn.current) setPlaying(false);
    }
  }
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => play(line)}
      style={{
        minHeight: 56,
        justifyContent: 'center',
        paddingHorizontal: 14,
        borderRadius: 12,
        backgroundColor: '#193550',
      }}
    >
      <Text style={{ color: '#C3F65A', fontWeight: '800', fontSize: 17 }}>
        {playing ? 'Stop voice' : 'Hear my club pick'}
      </Text>
    </Pressable>
  );
}
