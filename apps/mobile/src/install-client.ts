import { extractionUrl } from './extract-client';
import { webStore } from './web-storage';

const TOKEN_KEY = 'coopr.install.token.v1';
const ID_KEY = 'coopr.install.id.v1';
const REFRESH_AFTER_MS = 25 * 24 * 60 * 60 * 1000;

let memoryToken: string | null = null;
let memoryId: string | null = null;
let pending: Promise<string | null> | null = null;

function nativeApp(): boolean {
  return (globalThis as { navigator?: { product?: string } }).navigator?.product === 'ReactNative';
}

async function readSlot(key: string): Promise<string | null> {
  if (nativeApp()) {
    try {
      const SecureStore = await import('expo-secure-store');
      return SecureStore.getItem(key);
    } catch {
      return key === TOKEN_KEY ? memoryToken : memoryId;
    }
  }
  const disk = webStore();
  if (disk) {
    try { return disk.getItem(key); } catch { return null; }
  }
  return key === TOKEN_KEY ? memoryToken : memoryId;
}

async function writeSlot(key: string, value: string): Promise<void> {
  if (key === TOKEN_KEY) memoryToken = value;
  else memoryId = value;
  if (nativeApp()) {
    try {
      const SecureStore = await import('expo-secure-store');
      SecureStore.setItem(key, value);
      return;
    } catch {
      return;
    }
  }
  try { webStore()?.setItem(key, value); } catch { /* storage can be blocked */ }
}

export function resetInstallClient(): void {
  memoryToken = null;
  memoryId = null;
  pending = null;
}

export function installTokenIssuedAt(token: string): number | null {
  const issuedAt = Number(token.split('.')[2]);
  return Number.isSafeInteger(issuedAt) ? issuedAt : null;
}

export function installTokenNeedsRefresh(token: string, now = Date.now()): boolean {
  const issuedAt = installTokenIssuedAt(token);
  if (issuedAt == null) return true;
  return now - issuedAt >= REFRESH_AFTER_MS;
}

async function issueToken(origin: string, fetchImpl: typeof fetch, current: string | null): Promise<string | null> {
  try {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (current?.startsWith('v1.')) headers.authorization = `Bearer ${current}`;
    const response = await fetchImpl(`${origin}/v1/install`, {
      method: 'POST',
      headers,
      body: '{}',
    });
    if (!response.ok) return current?.startsWith('v1.') ? current : null;
    const body = await response.json() as { token?: unknown; installId?: unknown };
    if (typeof body.token !== 'string' || !body.token.startsWith('v1.')) return null;
    if (typeof body.installId === 'string' && /^[a-f0-9]{32}$/.test(body.installId)) {
      await writeSlot(ID_KEY, body.installId);
    }
    await writeSlot(TOKEN_KEY, body.token);
    return body.token;
  } catch {
    return current?.startsWith('v1.') ? current : null;
  }
}

async function refreshInstallToken(fetchImpl: typeof fetch, force: boolean): Promise<string | null> {
  const origin = extractionUrl();
  if (!origin) return null;
  const cached = memoryToken ?? await readSlot(TOKEN_KEY);
  if (!force && cached?.startsWith('v1.') && !installTokenNeedsRefresh(cached)) {
    memoryToken = cached;
    return cached;
  }
  if (!pending) pending = issueToken(origin, fetchImpl, cached?.startsWith('v1.') ? cached : null).finally(() => { pending = null; });
  return pending;
}

/** Cached install token for hosted caddie and weather. Null when issuance fails. */
export async function installAuthorization(fetchImpl: typeof fetch = fetch): Promise<string | null> {
  return refreshInstallToken(fetchImpl, false);
}

export async function refreshInstallAuthorization(fetchImpl: typeof fetch = fetch): Promise<string | null> {
  memoryToken = null;
  return refreshInstallToken(fetchImpl, true);
}

export async function hostedAuthHeaders(fetchImpl: typeof fetch = fetch): Promise<Record<string, string>> {
  const token = await installAuthorization(fetchImpl);
  return token ? { authorization: `Bearer ${token}` } : {};
}

export async function hostedFetch(url: string, init: RequestInit, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const first = await fetchImpl(url, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), ...(await hostedAuthHeaders(fetchImpl)) } });
  if (first.status !== 401) return first;
  const refreshed = await refreshInstallAuthorization(fetchImpl);
  if (!refreshed) return first;
  return fetchImpl(url, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), authorization: `Bearer ${refreshed}` } });
}
