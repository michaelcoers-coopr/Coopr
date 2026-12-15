import { browserGrant } from '@coopr/engine';

export async function withBrowserAccess(request: Request, method: 'GET' | 'POST', run: () => Promise<Response>) {
  const h = request.headers;
  const grant = browserGrant(h.get('origin'), method, process.env.COOPR_BROWSER_ORIGINS,
    h.get('access-control-request-method'), h.get('access-control-request-headers'));
  if (!grant) return new Response(null, { status: 403, headers: { vary: 'Origin', 'cache-control': 'no-store' } });
  const response = request.method === 'OPTIONS'
    ? new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
    : await run();
  for (const [key, value] of Object.entries(grant)) response.headers.append(key, value);
  return response;
}
