import type { ScanClub, StoredFit } from './bag-scan/types';
import { sanitizeClub, sanitizeFit } from './bag-scan/logic';
import { commitSnapshot, installBackend, load, readSnapshot, resetRuntime, retrySnapshotSave, snapshotSaveFailed, snapshotReadFailed, subscribeSnapshot, updateSnapshot } from './device/runtime';
import { safeSavedRead } from './safe-saved-read';
import {
  emptySnapshot,
  mergePlayingIntoBag,
  parseSnapshot,
  playingFromBag,
  serializeSnapshot,
  type DeviceSettings,
  type DeviceSnapshot,
  type PlayingClubView,
} from './device/snapshot';

export const DEVICE_KEY = 'coopr.device.v1';

const LEGACY_ROUNDS = 'coopr.analysis.rounds.v1';
const LEGACY_FIX = 'coopr.analysis.lastFix.v1';
const LEGACY_BAG = 'coopr.bag.scan.v1';
const LEGACY_FIT = 'coopr.bag.fit.v1';
const LEGACY_VOICE = 'coopr.voice';
const LEGACY_HANDS = 'coopr.talk.handsFree';
const LEGACY_CALLOUTS = 'coopr.talk.callouts';

let installed = false;

function webStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

function jsonItem(store: Storage, key: string): unknown {
  const raw = store.getItem(key);
  if (!raw) return null;
  return JSON.parse(raw) as unknown;
}

/** One-time read of the web keys this snapshot replaces. Native never had them. */
function legacySnapshot(store: Storage): DeviceSnapshot | null {
  try {
    const rounds = store.getItem(LEGACY_ROUNDS);
    const fix = store.getItem(LEGACY_FIX);
    const bag = store.getItem(LEGACY_BAG);
    const fit = store.getItem(LEGACY_FIT);
    const voice = store.getItem(LEGACY_VOICE);
    const handsRaw = store.getItem(LEGACY_HANDS);
    const calloutsRaw = store.getItem(LEGACY_CALLOUTS);
    if ([rounds, fix, bag, fit, voice, handsRaw, calloutsRaw].some((raw) => raw === '')
      || [handsRaw, calloutsRaw].some((raw) => raw !== null && raw !== '0' && raw !== '1')) throw new Error('Invalid previous saved data.');
    const hands = handsRaw === '1';
    const callouts = calloutsRaw === '1';
    if (!rounds && !fix && !bag && !fit && !voice && !hands && !callouts) return null;
    const base = emptySnapshot();
    return safeSavedRead(
      JSON.stringify({
        version: 1,
        bag: bag ? jsonItem(store, LEGACY_BAG) : [],
        fit: fit ? jsonItem(store, LEGACY_FIT) : base.fit,
        settings: {
          ...base.settings,
          voice: voice ?? base.settings.voice,
          handsFree: hands,
          callouts,
        },
        rounds: rounds ? jsonItem(store, LEGACY_ROUNDS) : [],
        lastFix: fix ? jsonItem(store, LEGACY_FIX) : null,
      }), parseSnapshot,
    );
  } catch {
    throw new Error('Previous saved data could not be loaded.');
  }
}

function readBacking(): string | null {
  const store = webStorage();
  if (!store) throw new Error('Storage is unavailable.');
  const existing = store.getItem(DEVICE_KEY);
  if (existing !== null) return existing;
  const legacy = legacySnapshot(store);
  return legacy ? serializeSnapshot(legacy) : null;
}

function writeBacking(json: string): void {
  const store = webStorage();
  if (!store) throw new Error('Storage is unavailable.');
  safeSavedRead(store.getItem(DEVICE_KEY), parseSnapshot);
  store.setItem(DEVICE_KEY, json);
}

export function hydrateDevice(): void {
  if (!installed) {
    installBackend({ read: readBacking, write: writeBacking });
    installed = true;
  }
  load();
}

export function readDevice(): DeviceSnapshot {
  if (!installed) hydrateDevice();
  return readSnapshot();
}

export function updateDevice(change: (current: DeviceSnapshot) => DeviceSnapshot): void {
  if (!installed) hydrateDevice();
  updateSnapshot(change);
}

export function subscribeDevice(listener: () => void): () => void {
  return subscribeSnapshot(listener);
}

export const deviceSaveFailed = snapshotSaveFailed;
export const deviceReadFailed = snapshotReadFailed;
export const retryDeviceSave = retrySnapshotSave;

export function tryUpdateDevice(change: (current: DeviceSnapshot) => DeviceSnapshot): boolean {
  if (!installed) hydrateDevice();
  return commitSnapshot(change);
}

/** Drops the in-memory copy and reads the same backing bytes again. */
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
