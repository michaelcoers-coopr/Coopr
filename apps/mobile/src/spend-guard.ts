/** In-memory rate and daily spend guards. No shared store is configured in this repo. */

const WINDOW_CAP = 4000;
interface WindowRow {
  times: number[];
  limit: number;
  windowMs: number;
}
const windows = new Map<string, WindowRow>();
const daily = new Map<string, { day: string; count: number }>();

export function resetSpendGuards(): void {
  windows.clear();
  daily.clear();
}

function recentTimes(row: WindowRow, now: number): number[] {
  return row.times.filter((at) => now - at < row.windowMs);
}

function penalized(row: WindowRow, now: number): boolean {
  return recentTimes(row, now).length >= row.limit;
}

function evictIdle(now: number, cap: number): void {
  if (windows.size <= cap) return;
  for (const [key, row] of windows) {
    if (windows.size <= cap) break;
    if (recentTimes(row, now).length === 0 || !penalized(row, now)) windows.delete(key);
  }
}

export function allowWindow(key: string, now: number, limit: number, windowMs: number): boolean {
  const current = windows.get(key);
  const recent = current ? recentTimes(current, now) : [];
  if (recent.length >= limit) {
    windows.delete(key);
    windows.set(key, { times: recent, limit, windowMs });
    return false;
  }
  recent.push(now);
  windows.delete(key);
  windows.set(key, { times: recent, limit, windowMs });
  evictIdle(now, WINDOW_CAP);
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
