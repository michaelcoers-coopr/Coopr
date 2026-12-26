import { protectedRecord } from './protected-record.native';
import type { ScanClub, StoredFit } from './bag-scan/types';
import { sanitizeClub, sanitizeFit } from './bag-scan/logic';
import { commitSnapshot, installBackend, load, readSnapshot, resetRuntime, retrySnapshotSave, snapshotSaveFailed, snapshotReadFailed, subscribeSnapshot, updateSnapshot } from './device/runtime';
import { mergePlayingIntoBag, parseSnapshot, playingFromBag, type DeviceSettings, type DeviceSnapshot, type PlayingClubView } from './device/snapshot';
import { safeSavedRead } from './safe-saved-read';

let installed = false;

async function openDeviceDb(): Promise<{ get(): string | null; set(json: string): void }> {
  const sqlite = await import('expo-sqlite');
  const db = sqlite.openDatabaseSync('coopr-round.db');
  db.execSync('CREATE TABLE IF NOT EXISTS device_state (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL)');
  db.execSync('PRAGMA secure_delete = ON');
  return protectedRecord('device', {
    get() {
      const row = db.getFirstSync<{ json: string }>('SELECT json FROM device_state WHERE id = 1');
      return row?.json ?? null;
    },
    set(json: string) {
      db.runSync('INSERT INTO device_state (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json', json);
    },
  }, text => { safeSavedRead(text, parseSnapshot); });
}

/** The bag, settings, and finished rounds live in SQLite on the phone. */
export async function hydrateDevice(): Promise<void> {
  if (!installed) {
    try {
      const db = await openDeviceDb();
      installBackend({ read: () => db.get(), write: (json) => {
        safeSavedRead(db.get(), parseSnapshot);
        db.set(json);
      } });
      installed = true;
    } catch {
      installBackend({
        read: () => { throw new Error('Storage is unavailable.'); },
        write: () => { throw new Error('Storage is unavailable.'); },
      });
      installed = false;
    }
  }
  load();
}

export function readDevice(): DeviceSnapshot {
  return readSnapshot();
}

export function updateDevice(change: (current: DeviceSnapshot) => DeviceSnapshot): void {
  updateSnapshot(change);
}

export function subscribeDevice(listener: () => void): () => void {
  return subscribeSnapshot(listener);
}

export const deviceSaveFailed = snapshotSaveFailed;
export const deviceReadFailed = snapshotReadFailed;
export const retryDeviceSave = retrySnapshotSave;
export const tryUpdateDevice = commitSnapshot;

export function resetDeviceFromStorage(): void {
  load();
}

export function resetDeviceForTests(): void {
  installed = false;
  resetRuntime();
}

export function readPlayerBag(): ScanClub[] {
  return readDevice().bag;
}

export function writePlayerBag(playing: readonly PlayingClubView[]): void {
  updateDevice((snap) => ({ ...snap, bag: mergePlayingIntoBag(snap.bag, playing) }));
}

export function replaceScanBag(clubs: readonly ScanClub[]): void {
  const bag = clubs.flatMap((item) => {
    const club = sanitizeClub(item);
    return club ? [club] : [];
  });
  updateDevice((snap) => ({ ...snap, bag }));
}

export function readPlayerFit(): StoredFit {
  return readDevice().fit;
}

export function writePlayerFit(fit: StoredFit): void {
  updateDevice((snap) => ({ ...snap, fit: sanitizeFit(fit) }));
}

export function writePlayerSettings(patch: Partial<DeviceSettings>): void {
  updateDevice((snap) => ({ ...snap, settings: { ...snap.settings, ...patch } }));
}

export function playingClubs(): PlayingClubView[] {
  return playingFromBag(readPlayerBag());
}
