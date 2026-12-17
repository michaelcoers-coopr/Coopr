import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { readCourseWeather, type CourseWeather } from './auburn-weather';

const loading = { available: false, reason: 'Checking weather.' } as const;

/** Retry only the weather request. Never re-run round hydration or score saves. */
export function useCourseWeather({ latitude, longitude }: { latitude: number; longitude: number }) {
  const [result, setResult] = useState<CourseWeather | null>(null);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setResult(null);
    void readCourseWeather(latitude, longitude).then(next => { if (active) setResult(next); });
    return () => { active = false; };
  }, [latitude, longitude, attempt]);

  useEffect(() => {
    const timer=setInterval(()=>retry(n=>n+1), 5*60*1000);
    return ()=>clearInterval(timer)
  },[])
  useEffect(() => {
    if (!result?.available || result.observedAt == null) return;
    const remaining = result.observedAt + 90 * 60000 - Date.now();
    const expiry = setTimeout(() => {
      setResult({ available: false, reason: 'Reading expired.' });
      retry(n => n + 1);
    }, Math.max(1000, remaining));
    return () => clearTimeout(expiry);
  }, [result]);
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
