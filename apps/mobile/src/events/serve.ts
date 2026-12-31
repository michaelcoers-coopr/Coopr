import { browserGrant } from '@coopr/engine';
import { clientIp } from '../api-guard';
import { bearerMatches, envInt, readGuardEnv } from '../install-auth';
import { allowWindow } from '../spend-guard';
import type { EventStore } from './store';
import type { CreateEventInput } from './types';

export const MAX_BODY = 800_000;
export const CSV_MAX = 32_000;
const FIELD_MAX = 280;
const TOKEN_FIELD_MAX = 80;

/**
 * Event routes do not use the caddie secret. A public board is a GET.
 * The organizer sends x-coopr-organizer. A scorer sends x-coopr-guest.
 * See docs/CHARITY_EVENTS.md.
 */
function headersFor(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = { ...browserGrant(origin, 'GET', process.env.COOPR_BROWSER_ORIGINS), 'cache-control': 'no-store' };
  headers['access-control-allow-headers'] = 'authorization, content-type, x-coopr-organizer, x-coopr-guest';
  headers['access-control-allow-methods'] = 'GET, POST, PATCH, DELETE, OPTIONS';
  return headers;
}

export function eventError(request: Request, status: number, error: string): Response {
  return json(request.headers.get('origin'), status, { error });
}

function json(origin: string | null, status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headersFor(origin), 'content-type': 'application/json' },
  });
}

function partsOf(request: Request): string[] {
  let path = request.url;
  try {
    path = new URL(request.url).pathname;
  } catch {
    path = request.url.split('?')[0] ?? '';
  }
  const marker = '/v1/events';
  const index = path.indexOf(marker);
  if (index < 0) return [];
  const rest = path.slice(index + marker.length).replace(/^\/+|\/+$/g, '');
  if (!rest) return [];
  return rest.split('/');
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (text.length > MAX_BODY) return null;
  if (!text.trim()) return {};
  const parsed = JSON.parse(text) as unknown;
  if (typeof parsed !== 'object' || parsed == null || Array.isArray(parsed)) return {};
  return parsed as Record<string, unknown>;
}

export function eventAccess(request: Request): Response | null {
  const origin = request.headers.get('origin');
  if (!browserGrant(origin, 'GET', process.env.COOPR_BROWSER_ORIGINS)) return eventError(request, 403, 'Origin not allowed.');
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: headersFor(origin) });
  if (Number(request.headers.get('content-length')) > MAX_BODY) return eventError(request, 413, 'Request too large.');
  return null;
}

function fieldTooLong(value: unknown, max: number): boolean {
  return typeof value === 'string' && value.length > max;
}

function bodyFieldsCapped(body: Record<string, unknown>): boolean {
  if (fieldTooLong(body.csv, CSV_MAX)) return false;
  if (fieldTooLong(body.name, 80) || fieldTooLong(body.charityName, 80) || fieldTooLong(body.charityUrl, FIELD_MAX)) return false;
  if (fieldTooLong(body.date, 32) || fieldTooLong(body.startTime, 16) || fieldTooLong(body.courseKey, 80) || fieldTooLong(body.accent, 16)) return false;
  if (fieldTooLong(body.playerName, 60) || fieldTooLong(body.teamName, 60) || fieldTooLong(body.groupId, TOKEN_FIELD_MAX) || fieldTooLong(body.playerId, TOKEN_FIELD_MAX)) return false;
  if (fieldTooLong(body.idempotencyKey, TOKEN_FIELD_MAX) || fieldTooLong(body.next, FIELD_MAX) || fieldTooLong(body.email, 120)) return false;
  if (fieldTooLong(body.dataUrl, Math.ceil(512 * 1024 * 4 / 3) + 64) || fieldTooLong(body.id, TOKEN_FIELD_MAX) || fieldTooLong(body.slot, 40)) return false;
  if (Array.isArray(body.groups)) {
    if (body.groups.length > 40) return false;
    for (const group of body.groups) {
      if (typeof group !== 'object' || group == null) continue;
      const row = group as { name?: unknown; players?: unknown };
      if (fieldTooLong(row.name, 60)) return false;
      if (Array.isArray(row.players) && row.players.length > 6) return false;
    }
  }
  if (Array.isArray(body.friends) && body.friends.length > 80) return false;
  return true;
}

function eventClientKey(request: Request): string | null {
  const guest = request.headers.get('x-coopr-guest')?.trim();
  if (guest) return `guest:${guest}`;
  const organizer = request.headers.get('x-coopr-organizer')?.trim();
  if (organizer) return `organizer:${organizer}`;
  return null;
}

function eventRateLimited(request: Request, now: number): boolean {
  const env = readGuardEnv();
  const ip = clientIp(request);
  const path = (() => {
    try { return new URL(request.url).pathname; } catch { return request.url; }
  })();
  const creating = request.method === 'POST' && /\/v1\/events\/?$/.test(path);
  const ipLimit = creating
    ? envInt(env.EVENT_CREATE_RATE_IP, 20, 1, 200)
    : envInt(env.EVENT_RATE_IP, 4000, 1, 20_000);
  const clientLimit = envInt(env.EVENT_RATE_CLIENT, 40, 1, 240);
  const globalLimit = envInt(env.EVENT_RATE_GLOBAL, 8000, 1, 40_000);
  const ipBucket = creating ? `event-create:${ip}` : `event-ip:${ip}`;
  if (!allowWindow(ipBucket, now, ipLimit, 60_000) || !allowWindow('event-global', now, globalLimit, 60_000)) return true;
  const client = eventClientKey(request);
  if (client && !allowWindow(`event-client:${client}`, now, clientLimit, 60_000)) return true;
  return false;
}

export async function serveEvent(request: Request, store: EventStore): Promise<Response> {
  const origin = request.headers.get('origin');
  const denied = eventAccess(request);
  if (denied) return denied;
  if (request.method !== 'OPTIONS' && eventRateLimited(request, Date.now())) {
    return json(origin, 429, { error: 'Too many event requests. Wait a minute.' });
  }
  try {
    const result = await routeEvent(request, store);
    return json(origin, result.status, result.body);
  } catch (error) {
    if (error instanceof SyntaxError) return json(origin, 400, { error: 'Bad request.' });
    return json(origin, 503, { error: 'Could not save. Refresh and try again.' });
  }
}

async function routeEvent(request: Request, store: EventStore): Promise<{ status: number; body: unknown }> {
  const parts = partsOf(request);
  const method = request.method.toUpperCase();
  const organizer = request.headers.get('x-coopr-organizer');
  const guest = request.headers.get('x-coopr-guest');
  if (parts.length === 0) {
    if (method === 'GET') {
      return { status: 404, body: { error: 'Enter an event code.' } };
    }
    if (method === 'POST') {
      const env = readGuardEnv();
      if (!bearerMatches(request.headers.get('authorization'), env.COOPR_EVENT_CREATE_TOKEN)) {
        return { status: 401, body: { error: 'Only an organizer can create an event.' } };
      }
      const body = await readBody(request);
      if (body == null) return { status: 413, body: { error: 'That upload is too large.' } };
      if (!bodyFieldsCapped(body)) return { status: 413, body: { error: 'A field is too long.' } };
      const created = store.create(body as unknown as CreateEventInput);
      if (!created.ok) return { status: created.status, body: { error: created.error } };
      return { status: 201, body: { event: created.event, organizerToken: created.organizerToken, joinPath: `/event/join?code=${created.event.code}` } };
    }
  }
  if (parts.length === 1 && parts[0] === 'demo' && method === 'POST') {
    return { status: 200, body: { event: store.ensureDemo() } };
  }
  const code = parts[0] ?? '';
  const action = parts[1] ?? '';
  if (!code || parts.length > 2) return { status: 404, body: { error: 'No event with that code.' } };
  if (parts.length === 1 && method === 'GET') {
    if (organizer) {
      const view = store.organizerView(code, organizer);
      if ('ok' in view) return { status: view.status, body: { error: view.error } };
      return { status: 200, body: { event: view } };
    }
    const event = store.publicView(code);
    if (!event) return { status: 404, body: { error: 'No event with that code.' } };
    return { status: 200, body: { event } };
  }
  if (parts.length === 1 && method === 'PATCH') {
    const body = await readBody(request);
    if (body == null) return { status: 413, body: { error: 'That upload is too large.' } };
    if (!bodyFieldsCapped(body)) return { status: 413, body: { error: 'A field is too long.' } };
    const updated = store.update(code, organizer, body);
    if (!updated.ok) return { status: updated.status, body: { error: updated.error } };
    return { status: 200, body: { event: updated.event } };
  }
  const body = await readBody(request);
  if (body == null) return { status: 413, body: { error: 'That upload is too large.' } };
  if (!bodyFieldsCapped(body)) return { status: 413, body: { error: 'A field is too long.' } };
  if (action === 'join' && method === 'POST') {
    const joined = store.join(code, body);
    if (!joined.ok) return { status: joined.status, body: { error: joined.error } };
    return { status: 200, body: joined };
  }
  if (action === 'score' && method === 'POST') {
    const posted = store.applyScore(code, { organizer, guest }, body);
    if (!posted.ok) return { status: posted.status, body: { error: posted.error, resetRequired: posted.resetRequired, scoreConflict: posted.scoreConflict } };
    return { status: 200, body: {
      ok: true, duplicate: posted.duplicate, stale: posted.stale, scorerId: posted.scorerId,
      eventCode: code.toUpperCase(), resetVersion: body.resetVersion, idempotencyKey: body.idempotencyKey,
      groupId: body.groupId, playerId: body.playerId, hole: body.hole, strokes: body.strokes, clientSeq: body.clientSeq,
    } };
  }
  if (action === 'reset' && method === 'POST') {
    const cleared = store.clearScores(code, organizer, body.resetVersion);
    if (!cleared.ok) return { status: cleared.status, body: { error: cleared.error, resetRequired: cleared.resetRequired } };
    return { status: 200, body: { event: cleared.event } };
  }
  if (action === 'roster' && method === 'POST') {
    const imported = store.importTeams(code, organizer, body.csv);
    if (!imported.ok) return { status: imported.status, body: { error: imported.error } };
    return { status: 200, body: { event: imported.event, teams: imported.teams } };
  }
  if (action === 'team' && method === 'POST') {
    const named = store.claimTeam(code, guest, body.teamName);
    if (!named.ok) return { status: named.status, body: { error: named.error } };
    return { status: 200, body: { event: named.event } };
  }
  if (action === 'mulligan' && method === 'POST') {
    const counted = store.useMulligan(code, guest, body);
    const receipt = { eventCode: code.toUpperCase(), resetVersion: body.resetVersion,
      idempotencyKey: body.idempotencyKey, hole: body.hole, final: true };
    if (counted.ok) return { status: 200, body: { ...counted, ...receipt } };
    if (counted.refusal) return { status: 409, body: { ...receipt, ...counted.refusal,
      ok: false, rejection: 'mulligan-limit', error: counted.error } };
    return { status: counted.status, body: { error: counted.error, resetRequired: counted.resetRequired } };
  }
  if (action === 'survey' && method === 'POST') {
    const saved = store.saveSurvey(code, guest, body);
    if (!saved.ok) return { status: saved.status, body: { error: saved.error } };
    return { status: 200, body: { ok: true } };
  }
  if (action === 'lock' && method === 'POST') {
    const locked = store.lockHole(code, organizer, body);
    if (!locked.ok) return { status: locked.status, body: { error: locked.error, resetRequired: locked.resetRequired } };
    return { status: 200, body: { ok: true } };
  }
  if (action === 'logos' && method === 'POST') {
    const added = store.addLogo(code, organizer, body.name, body.dataUrl);
    if (!added.ok) return { status: added.status, body: { error: added.error } };
    return { status: 201, body: { event: added.event } };
  }
  if (action === 'logos' && method === 'PATCH') {
    const assigned = store.assignLogo(code, organizer, body.id, body.slot, body.hole);
    if (!assigned.ok) return { status: assigned.status, body: { error: assigned.error } };
    return { status: 200, body: { event: assigned.event } };
  }
  if (action === 'logos' && method === 'DELETE') {
    const removed = store.removeLogo(code, organizer, body.id);
    if (!removed.ok) return { status: removed.status, body: { error: removed.error } };
    return { status: 200, body: { event: removed.event } };
  }
  return { status: 404, body: { error: 'No event with that code.' } };
}
