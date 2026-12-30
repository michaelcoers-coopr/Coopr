import type { LatLon } from '@coopr/domain';
import { webStore } from './web-storage';

/** Desk rounds write a preset name or a lat/lon here. The phone ignores it. */
export const GPS_SIM_KEY = 'coopr.gps.sim';

export function readStoredFix(): LatLon | 'tee' | 'approach' | 'green' | null {
  try {
    const raw = webStore()?.getItem(GPS_SIM_KEY) ?? null;
    if (!raw) return null;
    if (raw === 'tee' || raw === 'approach' || raw === 'green') return raw;
    const parsed = JSON.parse(raw) as { lat?: unknown; lon?: unknown };
    if (typeof parsed.lat !== 'number' || typeof parsed.lon !== 'number') return null;
    if (!Number.isFinite(parsed.lat) || !Number.isFinite(parsed.lon)) return null;
    return { lat: parsed.lat, lon: parsed.lon };
  } catch {
    return null;
  }
}

/** Provisional display eligibility, not survey accuracy or hazard-clearance assurance. */
export const GPS_DISPLAY_POLICY = { maxAgeMs: 30_000, maxAccuracyMeters: 25, futureToleranceMs: 1_000 } as const;

let locationDenied = false;

export function resetGpsPermissionCache() {
  locationDenied = false;
}

/** Only fresh device observations may enter live play. Desk presets are never live GPS. */
export function subscribeGps(onFix: (fix: LatLon | null) => void, onObservation?: (observedAt: number | null) => void): () => void {
  let stopped = false;
  let expiry: ReturnType<typeof setTimeout> | null = null;
  const unavailable = () => {
    if (expiry != null) clearTimeout(expiry);
    expiry = null;
    if (!stopped) { onObservation?.(null); onFix(null); }
  };
  unavailable();
  let subscription: { remove: () => void } | null = null;
  void (async () => {
    try {
      const Location = await import('expo-location');
      if (stopped) return;
      if (locationDenied) {
        if (!stopped) onFix(null);
        return;
      }
      const permission = await Location.requestForegroundPermissionsAsync();
      if (stopped || permission.status !== 'granted') {
        if (permission.status !== 'granted') locationDenied = true;
        if (!stopped) onFix(null);
        return;
      }
      const watch = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 1, timeInterval: 1500 },
        (position) => {
          if (stopped) return;
          const { latitude: lat, longitude: lon, accuracy } = position.coords;
          const age = Date.now() - position.timestamp;
          if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180 ||
              accuracy == null || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > GPS_DISPLAY_POLICY.maxAccuracyMeters ||
              !Number.isFinite(age) || age < -GPS_DISPLAY_POLICY.futureToleranceMs || age >= GPS_DISPLAY_POLICY.maxAgeMs || position.mocked === true) {
            unavailable();
            return;
          }
          if (expiry != null) clearTimeout(expiry);
          onObservation?.(position.timestamp);
          onFix({ lat, lon });
          expiry = setTimeout(unavailable, GPS_DISPLAY_POLICY.maxAgeMs - Math.max(0, age));
        },
        unavailable,
      );
      if (stopped) watch.remove();
      else subscription = watch;
    } catch {
      unavailable();
    }
  })();
  return () => {
    stopped = true;
    if (expiry != null) clearTimeout(expiry);
    subscription?.remove();
  };
}
