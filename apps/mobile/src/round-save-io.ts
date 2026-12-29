import { landingDetached, projectRound, restoreLanding, type LandingStore } from './landing-storage';
import { parseRoundSave, ROUND_KEY, type RoundSave } from './round-save';
import { webStore } from './web-storage';
import { safeSavedRead, safeSavedWrite } from './safe-saved-read';

function landing(store: Storage): LandingStore {
  const prefix = 'coopr.landing.v1.';
  return {
    get: batch => store.getItem(prefix + batch),
    put: (batch, json) => store.setItem(prefix + batch, json),
    list: () => {
      const batches: string[] = [];
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (key?.startsWith(prefix)) batches.push(key.slice(prefix.length));
      }
      return batches;
    },
  };
}

let readFailed = false;
let detached = false;
export function roundReadFailed(): boolean { return readFailed; }
export function landingMeasurementsDetached(): boolean { return detached; }

export function hasWebStorage(): boolean {
  return webStore() != null;
}

export function readRoundSync(): RoundSave | null {
  const store = webStore();
  try {
    if (!store) throw new Error('Storage is unavailable.');
    const primary = safeSavedRead(store.getItem(ROUND_KEY), parseRoundSave);
    const saved = restoreLanding(primary, landing(store));
    detached = landingDetached(primary, landing(store));
    readFailed = false;
    return saved;
  } catch {
    readFailed = true;
    detached = false;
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
  try { previous = safeSavedRead(store.getItem(ROUND_KEY), parseRoundSave); }
  catch { readFailed = true; return false; }
  try {
    const json = safeSavedWrite(save, parseRoundSave);
    const projected = projectRound(json, previous, landing(store));
    store.setItem(ROUND_KEY, projected);
    detached = landingDetached(safeSavedRead(projected, parseRoundSave), landing(store));
    return true;
  } catch {
    // The caller must keep the round open when a required write fails.
    return false;
  }
}
