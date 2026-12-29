import { browserGrant } from '@coopr/engine';
import type { EventStore } from './store';
import type { CreateEventInput } from './types';

export const MAX_BODY = 800_000;

/**
 * Event routes do not use the caddie secret. A public board is a GET.
 * The organizer sends x-coopr-organizer. A scorer sends x-coopr-guest.
 * See docs/CHARITY_EVENTS.md.
 */
function headersFor(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = { ...browserGrant(origin, 'GET', process.env.COOPR_BROWSER_ORIGINS), 'cache-control': 'no-store' };
  headers['access-control-allow-headers'] = 'content-type, x-coopr-organizer, x-coopr-guest';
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

export async function serveEvent(request: Request, store: EventStore): Promise<Response> {
  const origin = request.headers.get('origin');
  const denied = eventAccess(request);
  if (denied) return denied;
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
      const body = await readBody(request);
      if (body == null) return { status: 413, body: { error: 'That upload is too large.' } };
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
    const updated = store.update(code, organizer, body);
    if (!updated.ok) return { status: updated.status, body: { error: updated.error } };
    return { status: 200, body: { event: updated.event } };
  }
  const body = await readBody(request);
  if (body == null) return { status: 413, body: { error: 'That upload is too large.' } };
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
