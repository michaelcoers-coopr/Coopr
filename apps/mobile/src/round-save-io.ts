import { parseRoundSave, ROUND_KEY, type RoundSave } from './round-save';
import { webStore } from './web-storage';
import { safeSavedRead, safeSavedWrite } from './safe-saved-read';

let readFailed = false;
export function roundReadFailed(): boolean { return readFailed; }

export function hasWebStorage(): boolean {
  return webStore() != null;
}

export function readRoundSync(): RoundSave | null {
  const store = webStore();
  try {
    if (!store) throw new Error('Storage is unavailable.');
    const saved = safeSavedRead(store.getItem(ROUND_KEY), parseRoundSave);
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
  try { safeSavedRead(store.getItem(ROUND_KEY), parseRoundSave); }
  catch { readFailed = true; return false; }
  try {
    store.setItem(ROUND_KEY, safeSavedWrite(save, parseRoundSave));
    return true;
  } catch {
    // The caller must keep the round open when a required write fails.
    return false;
  }
}
