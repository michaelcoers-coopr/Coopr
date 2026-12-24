import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import type { CourseKey } from '@coopr/course';
import { subscribeGps } from '../gps-fix';
import { advanceDetector } from './advance';

export function useAutoNext(
  course: CourseKey | undefined,
  hole: number,
  scored: boolean,
  blocked: boolean,
  onNext: () => void,
) {
  const [enabled, setEnabled] = useState(false),
    [tracking, setTracking] = useState(false);
  const [active, setActive] = useState(false);
  const current = useRef({ blocked, onNext, scored });
  current.current = { blocked, onNext, scored };
  useFocusEffect(
    useCallback(() => {
      setActive(AppState.currentState === 'active');
      const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
      return () => {
        sub.remove();
        setActive(false);
      };
    }, []),
  );
  useEffect(() => {
    if (!course) setEnabled(false);
  }, [course]);
  useEffect(() => {
    setTracking(false);
    if (!enabled || !course || !active || hole >= 18) return;
    const advance = advanceDetector(course, hole);
    let timestamp: number | null = null;
    return subscribeGps(
      (fix) => {
        setTracking(!!fix);
        const state = current.current;
        if (advance(fix, timestamp, state.scored && !state.blocked) && AppState.currentState === 'active')
          state.onNext();
      },
      (t) => {
        timestamp = t;
      },
    );
  }, [course, hole, enabled, active]);
  if (!course || hole >= 18) return null;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel="GPS auto-advance"
      accessibilityState={{ checked: enabled }}
      style={{ padding: 12, backgroundColor: '#193550', borderRadius: 12, gap: 5 }}
      onPress={() => setEnabled(!enabled)}
    >
      <Text style={{ color: '#C3F65A', fontWeight: '800', fontSize: 17 }}>
        GPS auto-advance · {enabled ? (tracking ? 'On' : 'Waiting for GPS') : 'Off'}
      </Text>
      <Text style={{ color: 'white',fontSize:17 }}>
        After you visit the green and score, move to the next hole near its mapped tee. Foreground only. Use Next
        if GPS misses it.
      </Text>
    </Pressable>
  );
}
