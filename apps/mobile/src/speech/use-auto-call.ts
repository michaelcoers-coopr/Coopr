import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { advanceAutoCall, emptyAutoCall, type AutoCallState, type ShotPick } from './auto-call';
import { playbackState, speakCaddie, speechDidStart, stopCaddieSpeech, subscribePlayback } from './playback';

export function useAutoCaddieCall(input: {
  hole: number;
  pick: ShotPick | null;
  source: 'Card' | 'GPS' | 'Manual';
  gpsYards: number | null;
  gpsAt: number | null;
  screenYards: number | null;
  tee: string;
  active: boolean;
}) {
  const state = useRef<AutoCallState>(emptyAutoCall());
  const latest = useRef(input);
  latest.current = input;
  const started = useRef(false);
  const held = useRef(false);
  const [playback, setPlayback] = useState(playbackState);

  useEffect(() => subscribePlayback(() => setPlayback(playbackState())), []);

  useFocusEffect(
    useCallback(() => {
      return () => {
        stopCaddieSpeech();
      };
    }, []),
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        held.current = false;
        return;
      }
      held.current = true;
      if (speechDidStart()) started.current = true;
      stopCaddieSpeech();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!input.active) {
      stopCaddieSpeech();
      return;
    }
    const tick = () => {
      if (held.current || AppState.currentState !== 'active') return;
      const current = latest.current;
      if (speechDidStart()) started.current = true;
      const next = advanceAutoCall(state.current, {
        hole: current.hole,
        pick: current.pick,
        source: current.source,
        gpsYards: current.gpsYards,
        gpsAt: current.gpsAt,
        screenYards: current.screenYards,
        tee: current.tee,
        now: Date.now(),
        muted: playbackState().muted,
        started: started.current,
      });
      state.current = next.state;
      if (next.stop) stopCaddieSpeech();
      if (next.speak) {
        started.current = false;
        void speakCaddie(next.speak).then((ok) => {
          if (speechDidStart()) started.current = true;
          if (!ok && !speechDidStart()) started.current = false;
        });
      } else if (next.state.spokenKey) {
        started.current = true;
      }
    };
    tick();
    const timer = setInterval(tick, 400);
    return () => clearInterval(timer);
  }, [
    input.active,
    input.hole,
    input.pick?.label,
    input.pick?.yards,
    input.pick?.aim,
    input.pick?.fromTee,
    input.source,
    input.gpsYards,
    input.gpsAt,
    input.screenYards,
    input.tee,
  ]);

  return playback;
}
