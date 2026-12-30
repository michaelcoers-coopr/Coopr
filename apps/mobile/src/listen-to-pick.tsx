import { createContext, useContext, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { type CaddieDecision } from '@coopr/engine';
import { clubCall } from './club-call';
import { speakCaddie, stopCaddieSpeech } from './speech/playback';

export const SpokenAside = createContext('');

export function ListenToPick({ decision, current }: { decision: CaddieDecision; current?: () => CaddieDecision }) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const turn = useRef(0);
  const aside = useContext(SpokenAside);
  const advice = clubCall(decision);
  const line = advice && aside ? advice + ' ' + aside : advice;
  // Reject a retained press before it can acquire a fresh playback ticket.
  const owner = useMemo(() => ({}), [decision.id, line]);
  const focused = useRef<object | null>(null);
  useLayoutEffect(() => () => {
    focused.current = null;
    turn.current++;
    stopCaddieSpeech();
  }, [owner]);
  useFocusEffect(
    useCallback(() => {
      focused.current = owner;
      setPlaying(false);
      return () => {
        focused.current = null;
        stopCaddieSpeech();
        turn.current++;
      };
    }, [owner]),
  );
  if (!line) return null;
  async function play() {
    if (focused.current !== owner) return;
    if (playing) {
      turn.current++;
      stopCaddieSpeech();
      setPlaying(false);
      return;
    }
    const live = current?.() ?? decision;
    const spoken = clubCall(live);
    const text = spoken && aside ? spoken + ' ' + aside : spoken;
    if (!text) return;
    const ticket = ++turn.current;
    setPlaying(true);
    setFailed(false);
    const ok = await speakCaddie(text, true);
    if (ticket === turn.current) {
      setPlaying(false);
      setFailed(!ok);
    }
  }
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => play()}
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
