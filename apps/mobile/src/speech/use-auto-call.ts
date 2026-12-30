import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { advanceAutoCall, emptyAutoCall, type AutoCallState, type LineOutcome, type ShotPick } from './auto-call';
import {
  clearSpeechError,
  golferLinePlaying,
  golferLineStarted,
  markSpeechFailed,
  playbackState,
  speakCaddieOutcome,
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
  gpsOn?: boolean;
  gpsOffHole?: boolean;
  askOpen?: boolean;
  scored?: boolean;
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
  const attempt = useRef(0);
  const attemptKey = useRef<string | null>(null);
  const outcome = useRef<LineOutcome | null>(null);
  const outcomeKey = useRef<string | null>(null);
  const wasMuted = useRef(false);
  const handledListen = useRef(false);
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
      wasMuted.current = muted;
      if (!golferLineStarted()) handledListen.current = false;
      const listenAgain = golferLineStarted() && !handledListen.current;
      if (listenAgain) handledListen.current = true;
      if (listenAgain && attemptKey.current) {
        outcome.current = 'cancelled-after-start';
        outcomeKey.current = attemptKey.current;
        started.current = true;
      }
      const next = advanceAutoCall(state.current, {
        hole: current.hole,
        pick: current.pick,
        source: current.source,
        gpsYards: current.gpsYards,
        gpsAt: current.gpsAt,
        gpsOn: current.gpsOn,
        gpsOffHole: current.gpsOffHole,
        askOpen: current.askOpen,
        scored: current.scored,
        listening: golferLinePlaying(),
        screenYards: current.screenYards,
        tee: current.tee,
        par: current.par,
        atTee: current.atTee,
        now: Date.now(),
        muted,
        started: started.current,
        inFlight: inFlight.current || golferLinePlaying(),
        failed: state.current.failed,
        retry: listenAgain,
        outcome: outcome.current,
        outcomeKey: outcomeKey.current,
      });
      state.current = next.state;
      if (next.state.failed) markSpeechFailed();
      if (next.stop) {
        inFlight.current = false;
        stopCaddieSpeech();
      }
      if (next.speak && !golferLinePlaying()) {
        const id = ++attempt.current;
        const key = next.state.pendingKey;
        attemptKey.current = key;
        outcome.current = null;
        outcomeKey.current = null;
        started.current = false;
        inFlight.current = true;
        void speakCaddieOutcome(next.speak).then((result) => {
          if (id !== attempt.current) return;
          inFlight.current = false;
          const didStart = started.current || speechDidStart();
          if (result === 'finished' || didStart) {
            outcome.current = result === 'finished' ? 'finished' : 'cancelled-after-start';
            started.current = true;
            clearSpeechError();
          } else if (result === 'cancelled') {
            outcome.current = 'cancelled-before-start';
            started.current = false;
          } else {
            outcome.current = 'failed-before-start';
            started.current = false;
          }
          outcomeKey.current = key;
        });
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
    input.gpsOn,
    input.gpsOffHole,
    input.askOpen,
    input.scored,
    input.screenYards,
    input.tee,
    input.par,
    input.atTee,
  ]);

  return playback;
}
