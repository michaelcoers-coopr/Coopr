import { createContext, useContext, useCallback, useRef, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { type CaddieDecision } from '@coopr/engine';
import { clubCall } from './club-call';
import { playbackState, speakCaddie, stopCaddieSpeech } from './speech/playback';

export const SpokenAside = createContext('');

export function ListenToPick({ decision }: { decision: CaddieDecision }) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const turn = useRef(0);
  const aside = useContext(SpokenAside);
  const advice = clubCall(decision);
  const line = advice && aside ? advice + ' ' + aside : advice;
  useFocusEffect(
    useCallback(() => {
      setPlaying(false);
      return () => {
        stopCaddieSpeech();
        turn.current++;
      };
    }, [decision.id, line]),
  );
  if (!line) return null;
  async function play(text: string) {
    if (playing) {
      turn.current++;
      stopCaddieSpeech();
      setPlaying(false);
      return;
    }
    if (playbackState().muted) return;
    const ticket = ++turn.current;
    setPlaying(true);
    setFailed(false);
    const ok = await speakCaddie(text);
    if (ticket === turn.current) {
      setPlaying(false);
      setFailed(!ok);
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
      {failed ? <Text style={{ color: '#FFFFFF', marginTop: 6 }}>Caddie voice could not play.</Text> : null}
    </Pressable>
  );
}
