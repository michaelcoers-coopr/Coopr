import { parseRoundSave, type RoundSave, type SavedShot } from './round-save';
import { safeSavedRead, safeSavedWrite } from './safe-saved-read';
import { carryLandingOf } from '@coopr/engine';

/**
 * v1 readers preserve opaque shot IDs but reject unknown fields. Only measured
 * shots get a versioned storage reference. No measurement goes into an ID.
 * Write immutable batches first. The existing single round write publishes the
 * references. An interrupted write can leave an unreferenced batch, never a
 * half-updated scorecard. Never join by array position, club or distance.
 */
export interface LandingStore {
  get(batch: string): string | null;
  put(batch: string, json: string): void;
  list(): string[];
  drop(batch: string): void;
}
export const LANDING_DETACHED = 'Some landing measurements are saved but not attached to this round.';
export const LANDING_MISSING = 'Some landing measurements for this round could not be found.';
const reference = /^sim-pair-v1-([a-z0-9]+):(.+)$/;
type Entry = { id: string; binding: string; sideYds: number; intendedCarryYds: number };
function binding(s: SavedShot) {
  const { clubId, clubLabel, environment, origin, swingMode, carry, total, lateralMiss, sourceApp, capturedOn } = s;
  return JSON.stringify({ clubId, clubLabel, environment, origin, swingMode, carry, total, lateralMiss, sourceApp, capturedOn });
}

export function readBatch(raw: string | null, batch: string): Map<string, Entry> {
  const data = JSON.parse(raw ?? 'null');
  if (data?.version !== 1 || data.batch !== batch || !Array.isArray(data.entries)) throw Error('Invalid measurement batch.');
  const result = new Map<string, Entry>();
  for (const e of data.entries) {
    if (typeof e?.id !== 'string' || typeof e.binding !== 'string' || result.has(e.id) ||
        !carryLandingOf(JSON.parse(e.binding).carry, e)) throw Error('Invalid measurement entry.');
    result.set(e.id, e);
  }
  return result;
}

function lookup(save: RoundSave, store: LandingStore) {
  const batches = new Map<string, Map<string, Entry>>();
  const ids = new Set(save.localShots.filter(s => !reference.test(s.id)).map(s => s.id));
  return save.localShots.map(s => {
    const ref = reference.exec(s.id);
    if (!ref) return s;
    const id = ref[2]!;
    if (ids.has(id)) throw Error('Ambiguous shot identity.');
    ids.add(id);
    const batch = ref[1]!;
    if (!batches.has(batch)) batches.set(batch, readBatch(store.get(batch), batch));
    const e = batches.get(batch)!.get(id);
    if (!e || e.binding !== binding(s) || s.carryLanding || s.origin !== 'csv' ||
        s.environment !== 'simulator') throw Error('Unmatched measurement.');
    return { ...s, id, carryLanding: carryLandingOf(s.carry, e)! };
  });
}

export function restoreLanding(save: RoundSave | null, store: LandingStore): RoundSave | null {
  if (!save) return null;
  try {
    return { ...save, localShots: lookup(save, store) };
  } catch {
    // Keep the scorecard and every reference usable. Withhold the entire
    // pattern rather than recomputing on a biased subset. A score-only save
    // preserves these references so the original batch can be recovered.
    return save;
  }
}

export function projectRound(json: string, previous: RoundSave | null, store: LandingStore): string {
  const save = safeSavedRead(json, parseRoundSave)!;
  // Score edits (including Finish) must preserve all existing CSV evidence.
  // Allow a score-only update with intact unresolved refs during an outage.
  const incoming = new Map(save.localShots.map(s => [s.id, s]));
  for (const s of previous?.localShots ?? []) {
    const ref = reference.exec(s.id);
    if (!ref && !s.carryLanding) continue;
    const unchanged = ref && incoming.get(s.id);
    if (unchanged && !unchanged.carryLanding && binding(unchanged) === binding(s)) continue;
    const next = incoming.get(ref?.[2] ?? s.id);
    if (!next?.carryLanding || binding(next) !== binding(s) ||
        (s.carryLanding && JSON.stringify(s.carryLanding) !== JSON.stringify(next.carryLanding))) {
      throw Error('Existing measurement would be lost.');
    }
  }
  if (!save.localShots.some(s => s.carryLanding)) return json;
  const known = new Map<string, SavedShot>();
  if (previous?.localShots.some(s => reference.test(s.id))) {
    lookup(previous, store).forEach((s, i) => {
      const wire = previous.localShots[i]!;
      if (reference.test(wire.id)) known.set(s.id, wire);
    });
  }
  const indexed = new Set(save.localShots.filter(s => !s.carryLanding).map(s => s.id));
  const entries: Entry[] = [];
  // The token is an opaque local identifier, not a secret. Never replace
  // an existing batch, including an orphan left by a failed write.
  const batch = Date.now().toString(36) + Math.random().toString(36).slice(2);
  const localShots = save.localShots.map(s => {
    if (!s.carryLanding) return s;
    if (indexed.has(s.id) || reference.test(s.id) || !s.id.trim()) throw Error('Ambiguous shot identity.');
    indexed.add(s.id);
    const { carryLanding, ...base } = s;
    const prior = known.get(s.id);
    if (prior) {
      if (binding(prior) !== binding(s)) throw Error('Changed measurement binding.');
      return prior;
    }
    entries.push({ id: s.id, binding: binding(s), ...carryLanding });
    return { ...base, id: 'sim-pair-v1-' + batch + ':' + s.id };
  });
  const wire = { ...save, localShots };
  const raw = safeSavedWrite(wire, parseRoundSave);
  if (entries.length) {
    if (store.get(batch) !== null) throw Error('Batch already exists.');
    store.put(batch, JSON.stringify({ version: 1, batch, entries }));
  }
  // Reject an incomplete write, identity collision or a changed pair.
  if (JSON.stringify(lookup(wire, store).map(s => [s.id, s.carryLanding])) !==
      JSON.stringify(save.localShots.map(s => [s.id, s.carryLanding]))) throw Error('Measurement verification failed.');
  return raw;
}

function referenced(save: RoundSave | null) {
  const refs = new Set<string>();
  for (const shot of save?.localShots ?? []) {
    const ref = reference.exec(shot.id);
    if (ref) refs.add(ref[1] + ':' + ref[2]);
  }
  return refs;
}

/** One notice, or null on a healthy round. Missing batches are not described as saved. */
export function landingNoticeFor(save: RoundSave | null, store: LandingStore): string | null {
  let batches: string[] = [];
  try { batches = store.list(); } catch { return null; }
  const refs = referenced(save);
  let missing = false;
  let detached = false;
  for (const shot of save?.localShots ?? []) {
    const ref = reference.exec(shot.id);
    if (!ref) continue;
    try {
      if (!readBatch(store.get(ref[1]!), ref[1]!).has(ref[2]!)) missing = true;
    } catch { missing = true; }
  }
  const present = new Map<string, number>();
  for (const shot of save?.localShots ?? []) {
    const ref = reference.exec(shot.id);
    if (!ref) continue;
    try {
      const entry = readBatch(store.get(ref[1]!), ref[1]!).get(ref[2]!);
      if (!entry) continue;
      const key = entry.binding + '|' + entry.sideYds + '|' + entry.intendedCarryYds;
      present.set(key, (present.get(key) ?? 0) + 1);
    } catch { /* A referenced batch that cannot be read is already marked missing. */ }
  }
  for (const batch of batches) {
    let entries: Map<string, Entry>;
    try { entries = readBatch(store.get(batch), batch); }
    catch { continue; }
    for (const entry of entries.values()) {
      if (refs.has(batch + ':' + entry.id)) continue;
      const key = entry.binding + '|' + entry.sideYds + '|' + entry.intendedCarryYds;
      const left = present.get(key) ?? 0;
      if (left > 0) present.set(key, left - 1);
      else detached = true;
    }
  }
  if (missing) return LANDING_MISSING;
  if (detached) return LANDING_DETACHED;
  return null;
}

export function landingDetached(save: RoundSave | null, store: LandingStore): boolean {
  return landingNoticeFor(save, store) != null;
}

export function referencedBatches(raw: string | null): Set<string> {
  const batches = new Set<string>();
  const save = raw ? parseRoundSave(raw) : null;
  for (const shot of save?.localShots ?? []) {
    const ref = reference.exec(shot.id);
    if (ref) batches.add(ref[1]!);
  }
  return batches;
}

/** Drop only batches this save created, and only when the primary is confirmed not to use them. */
export function discardUnusedBatches(store: LandingStore, before: Set<string>, primaryRaw: string | null) {
  const used = referencedBatches(primaryRaw);
  for (const batch of store.list()) {
    if (!before.has(batch) && !used.has(batch)) store.drop(batch);
  }
}
