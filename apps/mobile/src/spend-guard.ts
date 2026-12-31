/** In-memory rate and daily spend guards. No shared store is configured in this repo. */

const WINDOW_CAP = 4000;
const windows = new Map<string, number[]>();
const daily = new Map<string, { day: string; count: number }>();

export function resetSpendGuards(): void {
  windows.clear();
  daily.clear();
}

function evictOldest(store: Map<string, number[]>, cap: number): void {
  while (store.size > cap) {
    const oldest = store.keys().next().value;
    if (oldest == null) break;
    store.delete(oldest);
  }
}

export function allowWindow(key: string, now: number, limit: number, windowMs: number): boolean {
  const recent = (windows.get(key) ?? []).filter((at) => now - at < windowMs);
  if (recent.length >= limit) {
    windows.delete(key);
    windows.set(key, recent);
    return false;
  }
  recent.push(now);
  windows.delete(key);
  windows.set(key, recent);
  evictOldest(windows, WINDOW_CAP);
  return true;
}

export function windowCount(): number {
  return windows.size;
}

function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** Reserve one paid upstream call. False when the daily cap is already used. */
export function reserveDaily(kind: string, cap: number, now: number): boolean {
  if (cap < 1) return false;
  const day = utcDay(now);
  const row = daily.get(kind);
  if (!row || row.day !== day) {
    daily.set(kind, { day, count: 1 });
    return true;
  }
  if (row.count >= cap) return false;
  row.count += 1;
  return true;
}

export function logCapTrip(kind: string, cap: number): void {
  console.warn(`COOPR spend cap tripped: ${kind} daily cap ${cap}`);
}
