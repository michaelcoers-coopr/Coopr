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
}
/** Last primary the current app committed. Older writers never touch this copy. */
export const ROUND_SHADOW = 'coopr.round.shadow.v1';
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

export function hasLandingRefs(save: RoundSave | null): boolean {
  return !!save?.localShots.some(s => reference.test(s.id));
}

/** Older writer replaced the primary with a snapshot that never saw these references. */
export function lostLandingRefs(primary: RoundSave | null, shadow: RoundSave | null): boolean {
  if (!shadow) return false;
  const refs = shadow.localShots.map(s => s.id).filter(id => reference.test(id));
  if (!refs.length) return false;
  const ids = new Set(primary?.localShots.map(s => s.id) ?? []);
  return refs.every(id => !ids.has(id));
}

export function readShadow(raw: string | null): RoundSave | null {
  if (raw == null) return null;
  try { return safeSavedRead(raw, parseRoundSave); }
  catch { return null; }
}

export function recoverCommittedRound(
  primaryRaw: string | null,
  shadowRaw: string | null,
  store: LandingStore,
  publishPrimary: (raw: string) => void,
  publishShadow: (raw: string) => void,
): { save: RoundSave | null; primary: RoundSave | null } {
  const primary = safeSavedRead(primaryRaw, parseRoundSave);
  const shadow = readShadow(shadowRaw);
  if (shadowRaw && lostLandingRefs(primary, shadow)) {
    try { publishPrimary(shadowRaw); } catch { /* The recovered record is still returned. */ }
    return { save: restoreLanding(shadow, store), primary: shadow };
  }
  // Keep the shadow aligned with a primary the older app already rewrote in place.
  if (primaryRaw && (hasLandingRefs(primary) || shadow) && primaryRaw !== shadowRaw) {
    try { publishShadow(primaryRaw); } catch { /* A later write refreshes the shadow. */ }
  }
  return { save: restoreLanding(primary, store), primary };
}
