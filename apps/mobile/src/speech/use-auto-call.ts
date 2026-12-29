import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { advanceAutoCall, emptyAutoCall, type AutoCallState, type ShotPick } from './auto-call';
import {
  clearSpeechError,
  markSpeechFailed,
  playbackState,
  speakCaddie,
  speechDidStart,
  stopCaddieSpeech,
  subscribePlayback,
} from './playback';

export function useAutoCaddieCall(input: {
  hole: number;
  pick: ShotPick | null;
  source: 'Card' | 'GPS' | 'Manual';
  gpsYards: number | null;
  gpsAt: number | null;
  screenYards: number | null;
  tee: string;
  par?: number | null;
  atTee?: boolean | null;
  active: boolean;
}) {
  const state = useRef<AutoCallState>(emptyAutoCall());
  const latest = useRef(input);
  latest.current = input;
  const started = useRef(false);
  const inFlight = useRef(false);
  const failed = useRef(false);
  const retry = useRef(false);
  const wasMuted = useRef(false);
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
      if (inFlight.current && speechDidStart()) started.current = true;
      const muted = playbackState().muted;
      if (wasMuted.current && !muted) retry.current = true;
      wasMuted.current = muted;
      if (failed.current && speechDidStart() && !inFlight.current) retry.current = true;
      const next = advanceAutoCall(state.current, {
        hole: current.hole,
        pick: current.pick,
        source: current.source,
        gpsYards: current.gpsYards,
        gpsAt: current.gpsAt,
        screenYards: current.screenYards,
        tee: current.tee,
        par: current.par,
        atTee: current.atTee,
        now: Date.now(),
        muted,
        started: started.current,
        inFlight: inFlight.current,
        failed: failed.current,
        retry: retry.current,
      });
      retry.current = false;
      state.current = next.state;
      failed.current = next.state.failed;
      if (next.state.failed) markSpeechFailed();
      if (next.stop) {
        inFlight.current = false;
        stopCaddieSpeech();
      }
      if (next.speak) {
        started.current = false;
        inFlight.current = true;
        void speakCaddie(next.speak).then((ok) => {
          inFlight.current = false;
          if (speechDidStart()) {
            started.current = true;
            clearSpeechError();
          } else if (!ok) started.current = false;
        });
      } else if (next.state.spokenKey && !next.state.pendingKey) {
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
    input.pick?.metric,
    input.source,
    input.gpsYards,
    input.gpsAt,
    input.screenYards,
    input.tee,
    input.par,
    input.atTee,
  ]);

  return playback;
}
