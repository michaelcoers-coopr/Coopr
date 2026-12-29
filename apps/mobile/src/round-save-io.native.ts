import { projectRound, recoverCommittedRound, readBatch, type LandingStore } from './landing-storage';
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

async function openRoundDb() {
  const sqlite = await import('expo-sqlite');
  const db = sqlite.openDatabaseSync('coopr-round.db');
  db.execSync('CREATE TABLE IF NOT EXISTS round_save (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL)');
  db.execSync('PRAGMA secure_delete = ON');
  const round = protectedRecord('round', {
    get() {
      const row = db.getFirstSync<{ json: string }>('SELECT json FROM round_save WHERE id = 1');
      return row?.json ?? null;
    },
    set(json: string) {
      db.runSync('INSERT INTO round_save (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json', json);
    },
  }, text => { safeSavedRead(text, parseRoundSave); });
  // Same protection boundary as the round. Create the table lazily so that
  // optional history cannot prevent a legacy scorecard from opening.
  function record(batch: string) {
    db.execSync('CREATE TABLE IF NOT EXISTS landing_v1 (batch TEXT PRIMARY KEY, json TEXT NOT NULL)');
    return protectedRecord('round', {
      get: () => db.getFirstSync<{ json: string }>('SELECT json FROM landing_v1 WHERE batch = ?', batch)?.json ?? null,
      set: json => { db.runSync('INSERT INTO landing_v1 (batch,json) VALUES (?,?)', batch, json); },
    }, text => { readBatch(text, batch); });
  }
  const landing: LandingStore = {
    get: batch => record(batch).get(),
    put: (batch, json) => record(batch).set(json),
  };
  db.execSync('CREATE TABLE IF NOT EXISTS round_shadow (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL)');
  const shadow = protectedRecord('round', {
    get() {
      const row = db.getFirstSync<{ json: string }>('SELECT json FROM round_shadow WHERE id = 1');
      return row?.json ?? null;
    },
    set(json: string) {
      db.runSync('INSERT INTO round_shadow (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json', json);
    },
  }, text => { safeSavedRead(text, parseRoundSave); });
  return { round, landing, shadow };
}

function load(db: Awaited<ReturnType<typeof openRoundDb>>) {
  return recoverCommittedRound(
    db.round.get(),
    db.shadow.get(),
    db.landing,
    raw => db.round.set(raw),
    raw => db.shadow.set(raw),
  );
}

export async function readRound(): Promise<RoundSave | null> {
  try {
    const db = await openRoundDb();
    const saved = load(db).save;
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
      let previous;
      try { previous = load(db).primary; }
      catch { readFailed = true; return false; }
      const projected = projectRound(json, previous, db.landing);
      db.shadow.set(projected);
      db.round.set(projected);
      return true;
    } catch {
      return false;
    }
  });
  pendingWrite = result;
  return result;
}
