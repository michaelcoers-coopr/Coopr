import { discardUnusedBatches, landingNoticeFor, projectRound, restoreLanding, readBatch, type LandingStore } from './landing-storage';
import { protectedRecord } from './protected-record.native';
import { parseRoundSave, type RoundSave } from './round-save';
import { safeSavedRead, safeSavedWrite } from './safe-saved-read';

let readFailed = false;
let notice: string | null = null;
export function roundReadFailed(): boolean { return readFailed; }
export function landingNotice(): string | null { return notice; }
export function landingMeasurementsDetached(): boolean { return notice != null; }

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
    list: () => {
      db.execSync('CREATE TABLE IF NOT EXISTS landing_v1 (batch TEXT PRIMARY KEY, json TEXT NOT NULL)');
      const rows = db.getAllSync?.<{ batch: string }>('SELECT batch FROM landing_v1') ?? [];
      return rows.map(row => row.batch);
    },
    drop: batch => {
      db.execSync('CREATE TABLE IF NOT EXISTS landing_v1 (batch TEXT PRIMARY KEY, json TEXT NOT NULL)');
      db.runSync('DELETE FROM landing_v1 WHERE batch = ?', batch);
    },
  };
  return { round, landing };
}

export async function readRound(): Promise<RoundSave | null> {
  try {
    const db = await openRoundDb();
    const primary = safeSavedRead(db.round.get(), parseRoundSave);
    const saved = restoreLanding(primary, db.landing);
    notice = landingNoticeFor(primary, db.landing);
    readFailed = false;
    return saved;
  } catch {
    readFailed = true;
    notice = null;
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
      let beforeRaw: string | null;
      try {
        beforeRaw = db.round.get();
        previous = safeSavedRead(beforeRaw, parseRoundSave);
      } catch { readFailed = true; return false; }
      let before = new Set<string>();
      try { before = new Set(db.landing.list()); } catch { before = new Set(); }
      let projected: string | null = null;
      try {
        projected = projectRound(json, previous, db.landing);
        db.round.set(projected);
        notice = landingNoticeFor(safeSavedRead(projected, parseRoundSave), db.landing);
        return true;
      } catch {
        try {
          const first = db.round.get();
          const second = db.round.get();
          if (first !== second || (first !== beforeRaw && first !== projected)) return false;
          const parsed = safeSavedRead(first, parseRoundSave);
          if (first === beforeRaw) discardUnusedBatches(db.landing, before, first);
          notice = landingNoticeFor(parsed, db.landing);
        } catch { /* An unreadable primary cannot authorize deleting a batch. */ }
        return false;
      }
    } catch {
      return false;
    }
  });
  pendingWrite = result;
  return result;
}
