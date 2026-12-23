import { eventStorage } from './storage';
import { DEMO_CODE, DEMO_ORGANIZER_TOKEN, POLL_MS, type EventFormat, type GuestRole, type LiveSession, type PublicEvent } from './types';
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
  const session = readJson<LiveSession>(store, SESSION_KEY);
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
  const items = readJson<OutboxEntry[]>(store, OUTBOX_KEY);
  return Array.isArray(items) ? items : [];
}

function saveOutbox(store: StorageLike, items: OutboxEntry[]) {
  store.setItem(OUTBOX_KEY, JSON.stringify(items));
}

function nextSeq(store: StorageLike): number {
  const current = Number(store.getItem(SEQ_KEY) ?? '0');
  const seq = Math.max(Date.now(), (Number.isFinite(current) ? current : 0) + 1);
  store.setItem(SEQ_KEY, String(seq));
  return seq;
}

/** Scorers only. Viewers look at the round and do not post. */
export function queueEventScore(hole: number, strokes: number | null, store: StorageLike = storage(), target?: string): OutboxEntry | null {
  const session = loadSession(store);
  if (!session || session.role !== 'scorer') return null;
  if (!Number.isInteger(hole) || hole < 1 || hole > 18) return null;
  const seq = nextSeq(store);
  const playerId = session.format === "stroke" && target ? target : session.playerId;
  const entry: OutboxEntry = {
    idempotencyKey: `${session.code}:${playerId}:${hole}:${seq}`,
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
export function localEventScores(code: string, groupId: string, store: StorageLike = storage(), target?: string): { hole: number; strokes: number | null; clientSeq: number }[] {
  return loadOutbox(store)
    .filter((entry) => entry.eventCode.toUpperCase() === code.toUpperCase() && entry.groupId === groupId && (!target || entry.playerId === target) && entry.strokes != null)
    .map((entry) => ({ hole: entry.hole, strokes: entry.strokes, clientSeq: entry.clientSeq }));
}

export function outboxNote(store: StorageLike = storage()): string | null {
  const session = loadSession(store);
  const items = loadOutbox(store).filter(e => session && e.eventCode === session.code && e.groupId === session.groupId && (e.scorerId ?? e.playerId) === session.playerId);
  if (items.some((item) => item.status === 'conflict')) return 'Score held';
  if (items.some((item) => item.status === 'pending')) return 'Saved locally · pending sync';
  if (items.some((item) => item.status === 'rejected')) return 'Not posted';
  return null;
}

export function rememberPublicEvent(event: PublicEvent, store: StorageLike = storage()): void {
  const map = readJson<Record<string, PublicEvent>>(store, BOARD_CACHE_KEY) ?? {};
  map[event.code.toUpperCase()] = event;
  store.setItem(BOARD_CACHE_KEY, JSON.stringify(map));
}

export function cachedPublicEvent(code: string, store: StorageLike = storage()): PublicEvent | null {
  const map = readJson<Record<string, PublicEvent>>(store, BOARD_CACHE_KEY) ?? {};
  return map[code.toUpperCase()] ?? null;
}

export async function eventRequest(path: string, init?: { method?: string; token?: string | null; guest?: string | null; body?: unknown }): Promise<{ status: number; body: Record<string, unknown> }> {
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

export async function flushEventOutbox(store: StorageLike = storage()): Promise<void> {
  const session = loadSession(store);
  if (!session) return;
  const batch = loadOutbox(store).filter(e => e.eventCode === session.code && e.groupId === session.groupId && (e.scorerId ?? e.playerId) === session.playerId && e.status === 'pending');
  if (!batch.length || session.role !== 'scorer') return;
  const next = await flushOutbox(batch, async (entry) => {
    const result = await eventRequest(`/v1/events/${encodeURIComponent(entry.eventCode)}/score`, {
      method: 'POST',
      guest: session.token,
      body: {
        groupId: entry.groupId,
        playerId: entry.playerId,
        hole: entry.hole,
        strokes: entry.strokes,
        clientSeq: entry.clientSeq,
        idempotencyKey: entry.idempotencyKey,
      },
    });
    // Only acknowledge a real score receipt. Never drop a queued tap on an unrelated 2xx.
    if (result.status >= 200 && result.status < 300 && result.body.ok !== true) return { status: 0 };
    const error = typeof result.body.error === 'string' ? result.body.error : undefined;
    return { status: result.status, error };
  });
  // A later correction can replace an entry while the network is in flight.
  const sent = new Set(batch.map(e => e.idempotencyKey));
  const held = new Map(next.map(e => [e.idempotencyKey, e]));
  saveOutbox(store, loadOutbox(store).flatMap(e =>
    !sent.has(e.idempotencyKey) ? [e] : held.get(e.idempotencyKey) ?? []));
}

export async function postMulligan(hole: number): Promise<string | null> {
  const session = loadSession();
  if (!session || session.role !== 'scorer') return 'Only the scorer counts mulligans.';
  const store = storage();
  const seq = nextSeq(store);
  const result = await eventRequest(`/v1/events/${encodeURIComponent(session.code)}/mulligan`, {
    method: 'POST',
    guest: session.token,
    body: { hole, idempotencyKey: `mul-${session.playerId}-${hole}-${seq}` },
  });
  if (result.status === 200) return null;
  if (!result.status) return 'Mulligan unconfirmed. Check the board before retrying.';
  return typeof result.body.error === 'string' ? result.body.error : 'The mulligan stayed on this phone.';
}

export async function loadPublicEvent(code: string): Promise<PublicEvent | null> {
  if (code.toUpperCase() === DEMO_CODE) await eventRequest('/v1/events/demo', { method: 'POST', body: {} });
  const result = await eventRequest(`/v1/events/${encodeURIComponent(code.toUpperCase())}`);
  const event = result.body.event;
  if (result.status === 200 && typeof event === 'object' && event != null) {
    try { rememberPublicEvent(event as PublicEvent); } catch { /* Cache quota must not hide a live board. */ }
    return event as PublicEvent;
  }
  return result.status === 0 || result.status >= 500 ? cachedPublicEvent(code) : null;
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
