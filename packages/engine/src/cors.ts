/** A missing Origin is a native/server request. It gets no browser grant.
 * Caller authentication is independent of this browser policy.
 */
export function browserGrant(
  origin: string | undefined | null,
  method: 'GET' | 'POST',
  list: string | undefined,
  requestedMethod?: string | null,
  requestedHeaders?: string | null,
): Record<string, string> | null {
  const headers = { vary: 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers' };
  if (origin == null) return headers;
  try {
    const url = new URL(origin);
    if (url.protocol !== 'https:' || url.origin !== origin ||
        !list?.split(',').some(item => item.trim() === origin)) return null;
  } catch { return null; }
  if (requestedMethod && requestedMethod !== method) return null;
  const allowed = ['authorization', 'content-type'];
  if (requestedHeaders && requestedHeaders.split(',').some(h => !allowed.includes(h.trim().toLowerCase()))) return null;
  return {
    ...headers,
    'access-control-allow-origin': origin,
    'access-control-allow-methods': method + ', OPTIONS',
    'access-control-allow-headers': allowed.join(', '),
  };
}
