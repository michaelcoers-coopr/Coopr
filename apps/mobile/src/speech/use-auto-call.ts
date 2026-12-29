import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { advanceAutoCall, emptyAutoCall, type AutoCallState, type ShotPick } from './auto-call';
import { playbackState, speakCaddie, stopCaddieSpeech, subscribePlayback } from './playback';

export function useAutoCaddieCall(input: {
  hole: number;
  pick: ShotPick | null;
  source: 'Card' | 'GPS' | 'Manual';
  gpsYards: number | null;
  gpsAt: number | null;
  active: boolean;
}) {
  const state = useRef<AutoCallState>(emptyAutoCall());
  const latest = useRef(input);
  latest.current = input;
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
    if (!input.active) {
      stopCaddieSpeech();
      return;
    }
    const tick = () => {
      const current = latest.current;
      const next = advanceAutoCall(state.current, {
        hole: current.hole,
        pick: current.pick,
        source: current.source,
        gpsYards: current.gpsYards,
        gpsAt: current.gpsAt,
        now: Date.now(),
        muted: playbackState().muted,
      });
      state.current = next.state;
      if (next.stop) stopCaddieSpeech();
      if (next.speak) void speakCaddie(next.speak);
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
  ]);

  return playback;
}
