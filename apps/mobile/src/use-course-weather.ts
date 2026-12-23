import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState, Linking } from 'react-native';
import { readCourseWeather, type CourseWeather } from './auburn-weather';

const loading = { available: false, reason: 'Checking weather.' } as const;
const disabled = { available: false, reason: 'Weather disabled.' } as const;
type CoursePoint = { latitude: number; longitude: number };

/** Only a confirmed practice screen supplies a point. Stop both transports on blur. */
export function useCourseWeather(point: CoursePoint | null) {
  const latitude = point?.latitude, longitude = point?.longitude;
  const [result, setResult] = useState<CourseWeather | null>(null);
  const [attempt, retry] = useState(0);
  useFocusEffect(useCallback(() => {
    if (latitude == null || longitude == null) return;
    let current: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function pause() {
      clearTimeout(timer);
      current?.abort();
      current = undefined;
      setResult(null);
    }
    const update = async () => {
      pause();
      if (AppState.currentState !== 'active') return;
      const controller = new AbortController();
      current = controller;
      const sky = await readCourseWeather(latitude, longitude, fetch, controller.signal);
      if (controller.signal.aborted) return;
      const remaining = sky.available && sky.observedAt != null
        ? sky.observedAt + 90 * 60000 - Date.now() : Infinity;
      setResult(remaining <= 0 ? { available: false, reason: 'Reading expired.' } : sky);
      timer = setTimeout(update, remaining <= 0 ? 300000 : Math.min(300000, remaining));
    };
    const sync = () => {
      if (AppState.currentState !== 'active') pause();
      else if (!current) void update();
    };
    const subscription = AppState.addEventListener('change', sync);
    sync();
    return () => { subscription.remove(); pause(); };
  }, [latitude, longitude, attempt]));
  if (!point) return { sky: disabled, weatherLabel: '' };
  if (!result) return { sky: loading, weatherLabel: 'Checking…' };
  if (result.available) return {
    sky: result,
    weatherLabel: `${Math.round(result.temperatureF)}°`,
    onWeather: () => void Linking.openURL(result.attribution.legalUrl).catch(()=>{}),
  };
  if (result.setup) return {
    sky: result,
    weatherLabel: result.setup === 'host' ? 'Not linked' : 'Setup needed',
  };
  return { sky: result, weatherLabel: 'Retry', onWeather: () => retry(attempt + 1) };
}
