import { protectedRecord } from './protected-record.native';
import { parseRoundSave, type RoundSave } from './round-save';
import { safeSavedRead, safeSavedWrite } from './safe-saved-read';

let readFailed = false;
export function roundReadFailed(): boolean { return readFailed; }

export function hasWebStorage(): boolean {
  return false;
}

export function readRoundSync(): RoundSave | null {
  return null;
}

async function openRoundDb(): Promise<{ get(): string | null; set(json: string): void }> {
  const sqlite = await import('expo-sqlite');
  const db = sqlite.openDatabaseSync('coopr-round.db');
  db.execSync('CREATE TABLE IF NOT EXISTS round_save (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL)');
  db.execSync('PRAGMA secure_delete = ON');
  return protectedRecord('round', {
    get() {
      const row = db.getFirstSync<{ json: string }>('SELECT json FROM round_save WHERE id = 1');
      return row?.json ?? null;
    },
    set(json: string) {
      db.runSync('INSERT INTO round_save (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json', json);
    },
  }, text => { safeSavedRead(text, parseRoundSave); });
}

export async function readRound(): Promise<RoundSave | null> {
  try {
    const db = await openRoundDb();
    const saved = safeSavedRead(db.get(), parseRoundSave);
    readFailed = false;
    return saved;
  } catch {
    readFailed = true;
    return null;
  }
}

// Preserve write order across the asynchronous database import/open, including Finish.
let pendingWrite: Promise<unknown> = Promise.resolve();
export function writeRound(save: RoundSave): Promise<boolean> {
  let json: string;
  try { json = safeSavedWrite(save, parseRoundSave); }
  catch { return Promise.resolve(false); }
  const result = pendingWrite.then(async () => {
    if (readFailed) return false;
    try {
      const db = await openRoundDb();
      try { safeSavedRead(db.get(), parseRoundSave); }
      catch { readFailed = true; return false; }
      db.set(json);
      return true;
    } catch {
      return false;
    }
  });
  pendingWrite = result;
  return result;
}
