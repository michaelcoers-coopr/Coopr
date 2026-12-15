import { emptySnapshot, parseSnapshot, type DeviceSnapshot } from './snapshot';
import { safeSavedRead, safeSavedWrite } from '../safe-saved-read';

interface Backend {
  read(): string | null;
  write(json: string): void;
}

let snapshot: DeviceSnapshot = emptySnapshot();
let backend: Backend | null = null;
let saveFailed = false;
let readFailed = false;
let loaded = false;
let dirty = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

export function installBackend(next: Backend): void {
  backend = next;
}

export function load(): void {
  if (!backend) return;
  // A reload must not replace edits that have not reached storage.
  if (dirty) return;
  try {
    snapshot = safeSavedRead(backend.read(), parseSnapshot);
    loaded = true;
    readFailed = false;
    saveFailed = false;
  } catch {
    readFailed = true;
    saveFailed = true;
  }
  notify();
}

export function readSnapshot(): DeviceSnapshot {
  return snapshot;
}

export function updateSnapshot(change: (current: DeviceSnapshot) => DeviceSnapshot): void {
  snapshot = change(snapshot);
  dirty = true;
  retrySnapshotSave();
}

export function snapshotSaveFailed(): boolean {
  return saveFailed;
}

export function snapshotReadFailed(): boolean { return readFailed || !loaded; }

/** Retry the latest in-memory copy, including any score entered while storage failed. */
export function retrySnapshotSave(): boolean {
  try {
    if (!backend || snapshotReadFailed()) throw new Error('Saved data must be loaded before saving.');
    backend.write(safeSavedWrite(snapshot, parseSnapshot));
    saveFailed = false;
    dirty = false;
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
    if (!backend || snapshotReadFailed()) throw new Error('Saved data must be loaded before saving.');
    backend.write(safeSavedWrite(next, parseSnapshot));
    snapshot = next;
    saveFailed = false;
    dirty = false;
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
  readFailed = false;
  loaded = false;
  dirty = false;
  listeners.clear();
}
