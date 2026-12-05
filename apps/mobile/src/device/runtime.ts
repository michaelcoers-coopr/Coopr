import { emptySnapshot, parseSnapshot, serializeSnapshot, type DeviceSnapshot } from './snapshot';

interface Backend {
  read(): string | null;
  write(json: string): void;
}

let snapshot: DeviceSnapshot = emptySnapshot();
let backend: Backend | null = null;
let saveFailed = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

export function installBackend(next: Backend): void {
  backend = next;
}

export function load(): void {
  if (!backend) return;
  try {
    snapshot = parseSnapshot(backend.read());
  } catch {
    snapshot = emptySnapshot();
  }
  notify();
}

export function readSnapshot(): DeviceSnapshot {
  return snapshot;
}

export function updateSnapshot(change: (current: DeviceSnapshot) => DeviceSnapshot): void {
  snapshot = change(snapshot);
  retrySnapshotSave();
}

export function snapshotSaveFailed(): boolean {
  return saveFailed;
}

/** Retry the latest in-memory copy, including any score entered while storage failed. */
export function retrySnapshotSave(): boolean {
  try {
    if (!backend) throw new Error('Storage is unavailable.');
    backend.write(serializeSnapshot(snapshot));
    saveFailed = false;
  } catch {
    saveFailed = true;
  }
  notify();
  return !saveFailed;
}

/** Destructive transitions commit to storage before replacing the in-memory copy. */
export function commitSnapshot(change: (current: DeviceSnapshot) => DeviceSnapshot): boolean {
  try {
    const next = change(snapshot);
    if (!backend) throw new Error('Storage is unavailable.');
    backend.write(serializeSnapshot(next));
    snapshot = next;
    saveFailed = false;
  } catch {
    saveFailed = true;
    notify();
    return false;
  }
  notify();
  return true;
}

export function subscribeSnapshot(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resetRuntime(): void {
  snapshot = emptySnapshot();
  backend = null;
  saveFailed = false;
  listeners.clear();
}
