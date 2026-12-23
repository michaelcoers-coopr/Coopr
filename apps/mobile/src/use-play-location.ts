import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState } from 'react-native';
import type { LatLon } from '@coopr/domain';
import type { AdviceMode } from '@coopr/engine';
import { subscribeGps } from './gps-fix';

type Session = {
  hole: number;
  mode: AdviceMode;
  signal: AbortSignal;
  player: LatLon | null;
  observedAt: number | null;
};

/** Full Tools can stay mounted under Home. A fix only belongs to the active visit. */
export function usePlayLocation(hole: number, mode: AdviceMode, confirmed: boolean) {
  const [session, setSession] = useState<Session | null>(null);
  const enabled = confirmed && mode !== 'devices_prohibited';
  useFocusEffect(useCallback(() => {
    if (!enabled) return;
    let stop: (() => void) | undefined;
    const pause = () => {
      stop?.();
      stop = undefined;
      setSession(null);
    };
    const sync = () => {
      if (AppState.currentState !== 'active') return pause();
      if (stop) return;
      const controller = new AbortController();
      const signal = controller.signal;
      let observedAt: number | null = null;
      const unsubscribe = subscribeGps(fix => {
        if (signal.aborted) return;
        const time = fix ? observedAt : null;
        setSession(current => {
          const same = current?.signal === signal && current.player?.lat === fix?.lat && current.player?.lon === fix?.lon;
          return { hole, mode, signal, observedAt: time, player: same ? current.player : fix };
        });
      }, time => { observedAt = time; });
      stop = () => {
        controller.abort();
        unsubscribe();
      };
    };
    const sub = AppState.addEventListener('change', sync);
    sync();
    return () => {
      sub.remove();
      pause();
    };
  }, [enabled, hole, mode]));
  const current = enabled && session?.hole === hole && session.mode === mode && !session.signal.aborted ? session : null;
  return {
    player: current?.player ?? null,
    gpsObservedAt: current?.observedAt ?? null,
    weatherSession: mode === 'practice' ? current?.signal ?? null : null,
  };
}
