import { eventStorage } from './storage';
import { validResetVersion, HOLE_COUNT, DEMO_CODE, DEMO_ORGANIZER_TOKEN, POLL_MS, type EventFormat, type GuestRole, type LiveSession, type PublicEvent } from './types';
import { enqueueScore, flushOutbox, type OutboxEntry } from './outbox';

export { POLL_MS };
export const SESSION_KEY = 'coopr.event.session.v1';
export const OUTBOX_KEY = 'coopr.event.outbox.v1';
export const ORGANIZER_KEY = 'coopr.event.organizer.v1';
export const SEQ_KEY = 'coopr.event.seq.v1';
export const BOARD_CACHE_KEY = 'coopr.event.board.v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const memory = new Map<string, string>();
const memoryStore: StorageLike = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => {
    memory.set(key, value);
  },
};

function storage(): StorageLike {
  const disk = eventStorage();
  if (!disk && typeof window !== 'undefined') return { getItem: () => null, setItem: () => { throw new Error('Event storage unavailable'); } };
  return disk ?? memoryStore;
}

/** Web board, TV board, QR code, and share link. The hosted EAS origin. */
export const HOSTED_EVENT_ORIGIN = 'https://coopr.expo.app';

function configuredOrigin(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  if (!trimmed || trimmed.includes('REPLACE')) return null;
  return trimmed.replace(/\/$/, '');
}

function nativeApp(): boolean {
  return (globalThis as { navigator?: { product?: string } }).navigator?.product === 'ReactNative';
}

// No implicit live host. A missing native origin must never post to an unrelated event service.
export function eventOrigin(): string | null {
  const configured = configuredOrigin(process.env.EXPO_PUBLIC_EVENT_ORIGIN);
  if (configured) {
    try {
      const url = new URL(configured);
      return url.protocol === 'https:' && url.origin === configured ? configured : null;
    } catch { return null; }
  }
  if (nativeApp()) return null;
  const origin = globalThis.location?.origin;
  return origin && origin !== 'null' ? origin : null;
}

export function joinPath(code: string): string {
  return `/event/join?code=${encodeURIComponent(code)}`;
}

export function joinLink(code: string): string {
  const origin = eventOrigin();
  const path = joinPath(code);
  return origin ? `${origin}${path}` : path;
}

function readJson<T>(store: StorageLike, key: string): T | null {
  const raw = store.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function canSaveEvent(): boolean {
  try {
    const disk = storage();
    const key = 'coopr.event.check';
    disk.setItem(key, '1');
    return disk.getItem(key) === '1';
  } catch { return false; }
}

export function loadSession(store: StorageLike = storage()): LiveSession | null {
  let session;
  try { session = readJson<LiveSession>(store, SESSION_KEY); } catch { return null; }
  if (!session || typeof session.token !== 'string' || typeof session.code !== 'string') return null;
  return session;
}

export function saveSession(session: LiveSession, store: StorageLike = storage()) {
  store.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(store: StorageLike = storage()) {
  store.setItem(SESSION_KEY, '');
}

export function organizerCodes(store: StorageLike = storage()): string[] {
  return Object.keys(readJson<Record<string, string>>(store, ORGANIZER_KEY) ?? {}).filter(k => /^[A-Z0-9]{6}$/.test(k));
}

export function loadOrganizerToken(code: string, store: StorageLike = storage()): string | null {
  if (code.toUpperCase() === DEMO_CODE) return DEMO_ORGANIZER_TOKEN;
  const map = readJson<Record<string, string>>(store, ORGANIZER_KEY) ?? {};
  return map[code.toUpperCase()] ?? null;
}

export function saveOrganizerToken(code: string, token: string, store: StorageLike = storage()) {
  const map = readJson<Record<string, string>>(store, ORGANIZER_KEY) ?? {};
  map[code.toUpperCase()] = token;
  store.setItem(ORGANIZER_KEY, JSON.stringify(map));
}

function loadOutbox(store: StorageLike): OutboxEntry[] {
  const raw = store.getItem(OUTBOX_KEY);
  if (raw === null) return [];
  const items: unknown = JSON.parse(raw);
  if (!Array.isArray(items) || !items.every(e => e && typeof e.eventCode === 'string'
    && typeof e.playerId === 'string' && typeof e.groupId === 'string'
    && typeof e.idempotencyKey === 'string' && Number.isInteger(e.hole)
    && Number.isSafeInteger(e.clientSeq) && (e.strokes === null || Number.isInteger(e.strokes))
    && ['pending', 'reset', 'conflict', 'rejected'].includes(e.status))) throw new Error('Unreadable score queue');
  if (new Set(items.map(item => item.idempotencyKey)).size !== items.length) throw new Error('Ambiguous score keys');
  return items.map(item => validResetVersion(item.resetVersion)
    ? item : { ...item, status: 'reset', error: 'Unknown round' });
}

function saveOutbox(store: StorageLike, items: OutboxEntry[]) {
  const raw = JSON.stringify(items);
  store.setItem(OUTBOX_KEY, raw);
  if (store.getItem(OUTBOX_KEY) !== raw) throw new Error('Score queue did not save');
}

function nextSeq(store: StorageLike): number {
  const current = Number(store.getItem(SEQ_KEY) ?? '0');
  const seq = Math.max(Date.now(), (Number.isFinite(current) ? current : 0) + 1);
  if (!Number.isSafeInteger(seq)) throw new Error('Invalid event sequence');
  store.setItem(SEQ_KEY, String(seq));
  if (store.getItem(SEQ_KEY) !== String(seq)) throw new Error('Sequence did not save');
  return seq;
}

/** Scorers only. Viewers look at the round and do not post. */
export function queueEventScore(hole: number, strokes: number | null, store: StorageLike = storage(), target: string | undefined, resetVersion: number): OutboxEntry | null {
  const session = loadSession(store);
  if (!validResetVersion(resetVersion) || !usableSession(session) || session.role !== 'scorer') return null;
  if (!validHole(hole) || (target !== undefined && !validPlayerId(target))) return null;
  if (strokes !== null && (!Number.isInteger(strokes) || strokes < 1 || strokes > 25)) return null;
  const seq = nextSeq(store);
  const playerId = session.format === 'stroke' && target ? target : session.playerId;
  const entry: OutboxEntry = {
    resetVersion,
    idempotencyKey: `${resetVersion}:${session.code}:${playerId}:${hole}:${seq}`,
    eventCode: session.code,
    groupId: session.groupId,
    playerId,
    scorerId: session.playerId,
    hole,
    strokes,
    clientSeq: seq,
    status: 'pending',
    error: null,
  };
  saveOutbox(store, enqueueScore(loadOutbox(store), entry));
  return entry;
}

/** Unsent scores for this team. The latest tap for a hole is last. */
export function localEventScores(code: string, groupId: string, store: StorageLike = storage(), target: string | undefined, resetVersion: number): { hole: number; strokes: number | null; clientSeq: number }[] {
  const session = loadSession(store);
  let items;
  try { items = loadOutbox(store); } catch { return []; }
  return items
    .filter(entry => belongsTo(entry, session) && entry.status === 'pending' && validResetVersion(resetVersion) && entry.resetVersion === resetVersion)
    .filter((entry) => entry.eventCode.toUpperCase() === code.toUpperCase() && entry.groupId === groupId && (!target || entry.playerId === target) && entry.strokes != null)
    .map((entry) => ({ hole: entry.hole, strokes: entry.strokes, clientSeq: entry.clientSeq }));
}

function belongsTo(e: OutboxEntry, session: LiveSession | null) {
  return session && e.eventCode === session.code && e.groupId === session.groupId
    && (validResetVersion(e.resetVersion)
      ? typeof e.scorerId === "string" && !!e.scorerId.trim() && e.scorerId === session.playerId
      : (e.scorerId ?? e.playerId) === session.playerId);
}

export function dismissResetScores(keys: string[], store: StorageLike = storage()) {
  const session = loadSession(store);
  saveOutbox(store, loadOutbox(store).filter(e =>
    !(belongsTo(e, session) && e.status === 'reset' && keys.includes(e.idempotencyKey))));
}

export function resetScoresForReview(store: StorageLike = storage()): OutboxEntry[] {
  const session = loadSession(store);
  try { return loadOutbox(store).filter(e => belongsTo(e, session) && e.status === 'reset'); }
  catch { return []; }
}

export function outboxNote(store: StorageLike = storage()): string | null {
  const session = loadSession(store);
  let items;
  try {
    const all = loadOutbox(store);
    // Keep orphaned records intact. A target player is not evidence of authorship.
    if (session && all.some(e => e.eventCode === session.code && e.groupId === session.groupId
      && validResetVersion(e.resetVersion) && (typeof e.scorerId !== 'string' || !e.scorerId.trim()))) {
      return 'Score held on this phone. Scorer identity missing. Review with the event desk.';
    }
    items = all.filter(e => belongsTo(e, session));
  }
  catch { return 'Cannot read saved scores. Check phone storage before scoring.'; }
  if (items.some(e => e.status === 'reset')) {
    const pending = items.some(e => e.status === 'pending') ? ' Other scores pending sync.' : '';
    return 'Scores held after a reset or missing round version. Review before re-entering.' + pending;
  }
  if (items.some((item) => item.status === 'conflict')) return 'Score held';
  if (items.some((item) => item.status === 'pending')) return 'Saved locally · pending sync';
  if (items.some((item) => item.status === 'rejected')) return 'Not posted';
  return null;
}

interface CachedBoard {
  event: PublicEvent;
  at: number;
}

function readBoardCache(store: StorageLike): Record<string, CachedBoard | PublicEvent> {
  return readJson<Record<string, CachedBoard | PublicEvent>>(store, BOARD_CACHE_KEY) ?? {};
}

function boardFromCache(row: CachedBoard | PublicEvent | undefined): CachedBoard | null {
  if (!row || typeof row !== 'object') return null;
  if ('event' in row && row.event && typeof row.event === 'object' && typeof row.at === 'number') return row;
  if ('code' in row && typeof row.code === 'string') return { event: row as PublicEvent, at: 0 };
  return null;
}

export function rememberPublicEvent(event: PublicEvent, store: StorageLike = storage(), at = Date.now()): void {
  const map = readBoardCache(store);
  map[event.code.toUpperCase()] = { event, at };
  store.setItem(BOARD_CACHE_KEY, JSON.stringify(map));
}

export function cachedPublicEvent(code: string, store: StorageLike = storage()): PublicEvent | null {
  try { return boardFromCache(readBoardCache(store)[code.toUpperCase()])?.event ?? null; }
  catch { return null; }
}

export function cachedBoardAgeMs(code: string, store: StorageLike = storage(), now = Date.now()): number | null {
  try {
    const row = boardFromCache(readBoardCache(store)[code.toUpperCase()]);
    if (!row || row.at <= 0) return null;
    return Math.max(0, now - row.at);
  } catch {
    return null;
  }
}

export function boardAgeLabel(ageMs: number | null): string {
  if (ageMs == null) return 'Showing the last saved board.';
  if (ageMs < 60_000) return 'Showing the last board from just now.';
  const minutes = Math.max(1, Math.round(ageMs / 60000));
  return minutes === 1 ? 'Showing the last board from 1 minute ago.' : `Showing the last board from ${minutes} minutes ago.`;
}

export async function eventRequest(path: string, init?: { method?: string; token?: string | null; guest?: string | null; createToken?: string | null; body?: unknown }): Promise<{ status: number; body: Record<string, unknown> }> {
  let origin: string | null = null;
  try {
    origin = eventOrigin();
  } catch {
    return { status: 0, body: { error: 'The live board host is not set on this phone.' } };
  }
  if (!origin) return { status: 0, body: { error: 'Scores stay on this phone until the event host is set.' } };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (init?.token) headers['x-coopr-organizer'] = init.token;
    if (init?.guest) headers['x-coopr-guest'] = init.guest;
    if (init?.createToken?.trim()) headers.authorization = `Bearer ${init.createToken.trim()}`;
    const response = await fetch(`${origin}${path}`, {
      method: init?.method ?? 'GET',
      redirect: 'error',
      signal: controller.signal,
      headers,
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const body = (await response.json()) as Record<string, unknown>;
    return { status: response.status, body };
  } catch {
    return { status: 0, body: { error: 'No signal. Check the connection and try again.' } };
  } finally { clearTimeout(timer); }
}

export function matchesScoreReceipt(body: Record<string, unknown> | null, expected: {
  eventCode: string; groupId: string; scorerId: string | null; playerId: string; resetVersion?: number;
  idempotencyKey: string; hole: number; strokes: number | null; clientSeq: number;
}): boolean {
  return body?.ok === true && typeof body.duplicate === 'boolean' && typeof body.stale === 'boolean'
    && body.error === undefined && body.rejection === undefined && body.resetRequired === undefined
    && body.scoreConflict === undefined && body.final === undefined && body.used === undefined && body.cap === undefined
    && validResetVersion(expected.resetVersion) && body.resetVersion === expected.resetVersion
    && body.idempotencyKey === expected.idempotencyKey && body.eventCode === expected.eventCode
    && body.groupId === expected.groupId && body.playerId === expected.playerId && body.scorerId === expected.scorerId
    && body.hole === expected.hole && body.strokes === expected.strokes && body.clientSeq === expected.clientSeq;
}

// Retrying an unconfirmed desk correction must not overwrite a newer scorer edit.
export async function postDeskScore(code: string, token: string | null, input: {
  groupId: string; playerId: string; hole: number; strokes: number; resetVersion: number;
}): Promise<string | null> {
  if (!validResetVersion(input.resetVersion)) return 'Refresh the event before scoring.';
  if (!Number.isInteger(input.hole) || input.hole < 1 || input.hole > HOLE_COUNT ||
    !Number.isInteger(input.strokes) || input.strokes < 1 || input.strokes > 25) return 'Check the hole and score.';
  const disk = eventStorage();
  if (!disk) return 'Cannot save the correction on this device.';
  const slot = 'coopr.event.desk.v1:' + JSON.stringify([code, input.resetVersion, input.groupId, input.playerId, input.hole, input.strokes]);
  try {
    const saved = disk.getItem(slot);
    const transaction = saved === null || saved === ''
      ? { clientSeq: nextSeq(disk), idempotencyKey: `org-${Date.now()}-${Math.random().toString(36).slice(2)}` }
      : JSON.parse(saved);
    if (!Number.isSafeInteger(transaction.clientSeq) || typeof transaction.idempotencyKey !== 'string'
      || !/^org-\d+-[a-z0-9]+$/.test(transaction.idempotencyKey)) return 'Check the saved correction before retrying.';
    const raw = JSON.stringify(transaction);
    disk.setItem(slot, raw);
    if (disk.getItem(slot) !== raw) return 'Correction not sent. Check device storage.';
    const body = { ...input, clientSeq: transaction.clientSeq as number, idempotencyKey: transaction.idempotencyKey as string };
    const result = await eventRequest(`/v1/events/${encodeURIComponent(code)}/score`, { method: 'POST', token, body });
    if (result.status !== 200 || !matchesScoreReceipt(result.body, { ...body, eventCode: code, scorerId: null }))
      return typeof result.body?.error === 'string' ? result.body.error : 'Score unconfirmed. Check the board.';
    if (disk.getItem(slot) === raw) {
      disk.setItem(slot, '');
      if (disk.getItem(slot) === raw) return 'Score confirmed. Check device storage before entering another correction.';
    }
    return result.body.stale || result.body.duplicate ? 'Correction acknowledged. Check the current board.' : null;
  } catch { return 'Correction unconfirmed. Check device storage and the board.'; }
}

export async function flushEventOutbox(store: StorageLike = storage()): Promise<void> {
  const session = loadSession(store);
  if (!usableSession(session)) return;
  const batch = loadOutbox(store).filter(e => belongsTo(e, session) && e.status === 'pending');
  if (!batch.length || session.role !== 'scorer') return;
  const next = await flushOutbox(batch, async (entry) => {
    const result = await eventRequest(`/v1/events/${encodeURIComponent(entry.eventCode)}/score`, {
      method: 'POST',
      guest: session.token,
      body: {
        resetVersion: entry.resetVersion,
        groupId: entry.groupId,
        playerId: entry.playerId,
        hole: entry.hole,
        strokes: entry.strokes,
        clientSeq: entry.clientSeq,
        idempotencyKey: entry.idempotencyKey,
      },
    });
    // Only acknowledge a real score receipt. Never drop a queued tap on an unrelated 2xx.
    if (result.status >= 200 && result.status < 300 && (result.status !== 200 ||
      !matchesScoreReceipt(result.body, { ...entry, scorerId: session.playerId }))) return { status: 0 };
    // Only the score endpoint's unambiguous failure shape may stop retries.
    if (result.status === 409 || result.status === 401 || result.status === 403) {
      const failure = result.body;
      if (typeof failure?.error !== 'string' || !failure.error.trim() ||
          (failure.ok !== undefined && failure.ok !== false) ||
          Object.keys(failure).some(k => !['error', 'ok', 'resetRequired', 'scoreConflict'].includes(k))) return { status: 0 };
      const reset = failure.resetRequired === true && failure.scoreConflict === undefined;
      const conflict = failure.resetRequired === undefined &&
        (failure.scoreConflict === 'locked' || failure.scoreConflict === 'identity');
      if (result.status === 409 ? !(reset || conflict)
        : failure.resetRequired !== undefined || failure.scoreConflict !== undefined) return { status: 0 };
    }
    const error = typeof result.body.error === 'string' ? result.body.error : undefined;
    return { status: result.status, error, resetRequired: result.body.resetRequired === true };
  });
  // A later correction can replace an entry while the network is in flight.
  const sent = new Set(batch.map(e => e.idempotencyKey));
  const held = new Map(next.map(e => [e.idempotencyKey, e]));
  saveOutbox(store, loadOutbox(store).flatMap(e =>
    e.status !== 'pending' || !belongsTo(e, session) || !sent.has(e.idempotencyKey) ? [e] : held.get(e.idempotencyKey) ?? []));
}

type PendingMulligan = {
  hole: number; idempotencyKey: string;
  // Unversioned v1 entries remain review-only in the original session slot.
  resetVersion?: number; playerId?: string;
};

function mulliganSlot(session: LiveSession) {
  return `coopr.event.mulligans.v1:${session.code}:${session.groupId}:${session.playerId}`;
}

function validPlayerId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.trim() === value;
}

function validHole(hole: number) {
  return Number.isInteger(hole) && hole >= 1 && hole <= HOLE_COUNT;
}

function usableSession(session: LiveSession | null): session is LiveSession {
  return !!session && validPlayerId(session.groupId) && validPlayerId(session.playerId)
    && (session.format === 'stroke' || session.format === 'scramble')
    && (session.role === 'scorer' || session.role === 'viewer')
    && typeof session.code === 'string' && session.code.length > 0
    && typeof session.token === 'string' && session.token.length > 0;
}

// Counted receipts freeze the event cap. Established limits never issue more than 20.
const MULLIGAN_RECEIPT_MAX = 20;

// An unreadable receipt must never be mistaken for permission to start a new use.
export function pendingMulligans(session: LiveSession): PendingMulligan[] | null {
  try {
    if (!usableSession(session)) return null;
    const store = eventStorage();
    if (!store) return null;
    const raw = store.getItem(mulliganSlot(session));
    if (raw === null) return [];
    const items = JSON.parse(raw);
    if (!Array.isArray(items) || !items.every(item => validHole(item?.hole) &&
      typeof item.idempotencyKey === 'string' && /^mul-\d{1,16}-[a-z0-9]{1,32}$/.test(item.idempotencyKey))) return null;
    if (new Set(items.map(item => item.idempotencyKey)).size !== items.length ||
      new Set(items.map(item => JSON.stringify([item.resetVersion, item.playerId, item.hole]))).size !== items.length) return null;
    if (items.some(item => item.resetVersion !== undefined &&
      (!validResetVersion(item.resetVersion) || typeof item.playerId !== 'string' || !item.playerId))) return null;
    return items;
  } catch { return null; }
}

function saveMulligans(store: StorageLike, session: LiveSession, items: PendingMulligan[]) {
  const slot = mulliganSlot(session);
  const value = JSON.stringify(items);
  store.setItem(slot, value);
  if (store.getItem(slot) !== value) throw new Error('Mulligan save failed');
}

export function dismissHeldUses(session: LiveSession, version: number, keys: string[]) {
  const disk = eventStorage();
  const current = pendingMulligans(session);
  if (!disk || !current || !validResetVersion(version) || loadSession(disk)?.token !== session.token)
    throw new Error('Refresh the current scorer card.');
  saveMulligans(disk, session, current.filter(item => !keys.includes(item.idempotencyKey)
    || (item.resetVersion !== undefined && item.resetVersion >= version)));
}

export async function postMulligan(hole: number, resetVersion: number, retryKey?: string, target?: string): Promise<string | null> {
  const store = eventStorage();
  if (!store) return 'Mulligans need storage on this phone.';
  const session = loadSession(store);
  if (!usableSession(session) || session.role !== 'scorer') return 'Only the scorer counts mulligans.';
  if (!validResetVersion(resetVersion)) return 'Reconnect to refresh the event card.';
  const playerId = target === undefined ? session.playerId : target;
  if (!validPlayerId(playerId)) return 'Pick a player on this team.';
  if (!validHole(hole)) return 'Pick a hole from 1 to 18.';
  const pending = pendingMulligans(session);
  if (!pending) return 'Cannot read pending mulligans. Check this phone’s storage.';
  if (pending.some(item => item.resetVersion === undefined && item.hole === hole))
    return 'Review the unversioned mulligan with the event desk before entering another.';
  let entry = pending.find(item => item.hole === hole && item.resetVersion === resetVersion && item.playerId === playerId);
  if (retryKey !== undefined && retryKey !== entry?.idempotencyKey) return 'That retry is no longer pending.';
  if (!entry) {
    // Persist before sending. A new use on this hole needs the previous receipt first.
    try {
      entry = { hole, resetVersion, playerId, idempotencyKey: `mul-${nextSeq(store)}-${Math.random().toString(36).slice(2) || '0'}` };
      saveMulligans(store, session, [...pending, entry]);
    } catch { return 'Not sent. Check this phone’s storage.'; }
  }
  const result = await eventRequest(`/v1/events/${encodeURIComponent(session.code)}/mulligan`, {
    method: 'POST',
    guest: session.token,
    body: { hole, resetVersion, playerId, idempotencyKey: entry.idempotencyKey },
  });
  const { status, body } = result;
  // Generic errors and older servers cannot attest to this particular use.
  const matches = body?.idempotencyKey === entry.idempotencyKey && body.hole === hole
    && body.final === true && body.resetRequired === undefined && body.eventCode === session.code
    && body.scoreConflict === undefined && body.stale === undefined && body.strokes === undefined && body.clientSeq === undefined
    && body.groupId === session.groupId && body.scorerId === session.playerId
    && body.playerId === playerId && body.resetVersion === resetVersion;
  const counted = matches && status === 200 && body.ok === true && body.error === undefined
    && body.rejection === undefined && typeof body.duplicate === 'boolean'
    && typeof body.used === 'number' && Number.isSafeInteger(body.used) && body.used > 0 && body.used <= MULLIGAN_RECEIPT_MAX
    && typeof body.cap === 'number' && Number.isSafeInteger(body.cap) && body.cap > 0 && body.cap <= MULLIGAN_RECEIPT_MAX
    && body.used <= body.cap;
  const rejected = matches && status === 409 && body.ok === false && body.rejection === 'mulligan-limit'
    && typeof body.error === 'string' && body.error.trim().length > 0
    && body.duplicate === undefined && body.used === undefined && body.cap === undefined;
  if (!counted && !rejected) {
    if (status === 409 && body?.resetRequired === true) return 'Event reset. Refresh and review the held mulligan.';
    return status === 401 || status === 403
      ? 'Mulligan pending. Check scorer access with the event desk.'
      : 'Mulligan pending. Retry when connected.';
  }
  // Another hole or a newer use may have been saved while this response was in flight.
  const current = pendingMulligans(session);
  if (!current) return 'Cannot read pending mulligans. Check this phone’s storage.';
  const remaining = current.filter(item => item.idempotencyKey !== entry.idempotencyKey);
  try {
    if (remaining.length !== current.length) saveMulligans(store, session, remaining);
  } catch { return 'Could not save the reply. Check this phone’s storage and retry.'; }
  return counted ? null : String(body.error);
}

export interface BoardLoad {
  event: PublicEvent | null;
  stale: boolean;
  ageMs: number | null;
}

export async function loadPublicBoard(code: string): Promise<BoardLoad> {
  if (code.toUpperCase() === DEMO_CODE) await eventRequest('/v1/events/demo', { method: 'POST', body: {} });
  const session = loadSession();
  const guest = session?.code === code.toUpperCase() ? session.token : null;
  const result = await eventRequest(`/v1/events/${encodeURIComponent(code.toUpperCase())}`, { guest });
  const event = result.body.event;
  if (result.status === 200 && typeof event === 'object' && event != null) {
    try { rememberPublicEvent(event as PublicEvent); } catch { /* Cache quota must not hide a live board. */ }
    return { event: event as PublicEvent, stale: false, ageMs: 0 };
  }
  if (result.status === 0 || result.status === 429 || result.status >= 500) {
    const cached = cachedPublicEvent(code);
    return { event: cached, stale: cached != null, ageMs: cached ? cachedBoardAgeMs(code) : null };
  }
  return { event: null, stale: false, ageMs: null };
}

export async function loadPublicEvent(code: string): Promise<PublicEvent | null> {
  return (await loadPublicBoard(code)).event;
}

export function sessionFromJoin(code: string, body: Record<string, unknown>): LiveSession | null {
  if (typeof body.token !== 'string' || typeof body.groupId !== 'string' || typeof body.playerId !== 'string') return null;
  const role: GuestRole = body.role === 'scorer' ? 'scorer' : 'viewer';
  const format: EventFormat = body.format === 'stroke' ? 'stroke' : 'scramble';
  return {
    code: code.toUpperCase(),
    eventName: typeof body.eventName === 'string' ? body.eventName : 'Live event',
    format,
    groupId: body.groupId,
    playerId: body.playerId,
    name: typeof body.name === 'string' ? body.name : 'Guest',
    role,
    token: body.token,
    scorerName: typeof body.scorerName === 'string' ? body.scorerName : 'the scorer',
  };
}
