import { withBrowserAccess } from './browser-access';
import { allowWindow } from './spend-guard';
import { clientIp } from './api-guard';
import {
  envInt,
  installSecret,
  issueInstallToken,
  newInstallId,
  readGuardEnv,
  readInstallClaims,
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
  const ipLimit = envInt(env.INSTALL_RATE_IP, 240, 1, 2000);
  const globalLimit = envInt(env.INSTALL_RATE_GLOBAL, 600, 1, 4000);
  if (!allowWindow(`install-ip:${ip}`, now, ipLimit, 60_000) || !allowWindow('install-global', now, globalLimit, 60_000)) {
    return json(429, { error: 'Too many installs. Wait a minute.' });
  }
  const presented = readInstallClaims(request.headers.get('authorization'), env, now, true);
  const installId = presented?.installId ?? newInstallId();
  return json(200, { installId, token: issueInstallToken(secret, installId, now), expiresInMs: 30 * 24 * 60 * 60 * 1000 });
}
