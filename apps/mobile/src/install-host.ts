import { withBrowserAccess } from './browser-access';
import { allowWindow } from './spend-guard';
import { clientIp } from './api-guard';
import {
  envInt,
  installSecret,
  issueInstallToken,
  newInstallId,
  readGuardEnv,
  validInstallId,
  type GuardEnv,
} from './install-auth';

const RESPONSE_HEADERS = { 'cache-control': 'no-store', 'content-type': 'application/json' };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: RESPONSE_HEADERS });
}

export async function serveInstall(request: Request, env: GuardEnv = readGuardEnv(), now = Date.now()): Promise<Response> {
  return withBrowserAccess(request, 'POST', () => processInstall(request, env, now));
}

async function processInstall(request: Request, env: GuardEnv, now: number): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'POST the install.' });
  const secret = installSecret(env);
  if (!secret) return json(503, { error: 'Install tokens are not configured.' });
  const ip = clientIp(request);
  const ipLimit = envInt(env.INSTALL_RATE_IP, 10, 1, 120);
  const globalLimit = envInt(env.INSTALL_RATE_GLOBAL, 60, 1, 600);
  if (!allowWindow(`install-ip:${ip}`, now, ipLimit, 60_000) || !allowWindow('install-global', now, globalLimit, 60_000)) {
    return json(429, { error: 'Too many installs. Wait a minute.' });
  }
  let installId = newInstallId();
  try {
    const parsed: unknown = await request.json();
    const posted = typeof parsed === 'object' && parsed != null ? (parsed as { installId?: unknown }).installId : null;
    if (typeof posted === 'string' && validInstallId(posted)) installId = posted;
  } catch {
    // A missing body still gets a fresh install id.
  }
  return json(200, { installId, token: issueInstallToken(secret, installId, now), expiresInMs: 30 * 24 * 60 * 60 * 1000 });
}
