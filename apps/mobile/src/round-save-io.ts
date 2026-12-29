import { projectRound, recoverCommittedRound, ROUND_SHADOW, type LandingStore } from './landing-storage';
import { parseRoundSave, ROUND_KEY, type RoundSave } from './round-save';
import { webStore } from './web-storage';
import { safeSavedRead, safeSavedWrite } from './safe-saved-read';

function landing(store: Storage): LandingStore {
  const key = (batch: string) => 'coopr.landing.v1.' + batch;
  return {
    get: batch => store.getItem(key(batch)),
    put: (batch, json) => store.setItem(key(batch), json),
  };
}

let readFailed = false;
export function roundReadFailed(): boolean { return readFailed; }

export function hasWebStorage(): boolean {
  return webStore() != null;
}

function load(store: Storage) {
  return recoverCommittedRound(
    store.getItem(ROUND_KEY),
    store.getItem(ROUND_SHADOW),
    landing(store),
    raw => store.setItem(ROUND_KEY, raw),
    raw => store.setItem(ROUND_SHADOW, raw),
  );
}

export function readRoundSync(): RoundSave | null {
  const store = webStore();
  try {
    if (!store) throw new Error('Storage is unavailable.');
    const saved = load(store).save;
    readFailed = false;
    return saved;
  } catch {
    readFailed = true;
    return null;
  }
}

export async function readRound(): Promise<RoundSave | null> {
  return readRoundSync();
}

export async function writeRound(save: RoundSave): Promise<boolean> {
  const store = webStore();
  if (!store || readFailed) return false;
  let previous;
  try { previous = load(store).primary; }
  catch { readFailed = true; return false; }
  try {
    const json = safeSavedWrite(save, parseRoundSave);
    const projected = projectRound(json, previous, landing(store));
    // Shadow first. A crash after this still recovers on the next read.
    store.setItem(ROUND_SHADOW, projected);
    store.setItem(ROUND_KEY, projected);
    return true;
  } catch {
    // The caller must keep the round open when a required write fails.
    return false;
  }
}
