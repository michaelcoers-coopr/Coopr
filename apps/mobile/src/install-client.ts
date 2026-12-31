import { extractionUrl } from './extract-client';
import { webStore } from './web-storage';

const TOKEN_KEY = 'coopr.install.token.v1';
const ID_KEY = 'coopr.install.id.v1';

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

function randomInstallId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function resetInstallClient(): void {
  memoryToken = null;
  memoryId = null;
  pending = null;
}

async function issueToken(origin: string, fetchImpl: typeof fetch): Promise<string | null> {
  let installId = await readSlot(ID_KEY);
  if (!installId || !/^[a-f0-9]{32}$/.test(installId)) {
    installId = randomInstallId();
    await writeSlot(ID_KEY, installId);
  }
  try {
    const response = await fetchImpl(`${origin}/v1/install`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ installId }),
    });
    if (!response.ok) return null;
    const body = await response.json() as { token?: unknown; installId?: unknown };
    if (typeof body.token !== 'string' || !body.token.startsWith('v1.')) return null;
    if (typeof body.installId === 'string' && /^[a-f0-9]{32}$/.test(body.installId)) {
      await writeSlot(ID_KEY, body.installId);
    }
    await writeSlot(TOKEN_KEY, body.token);
    return body.token;
  } catch {
    return null;
  }
}

/** Cached install token for hosted caddie and weather. Null when issuance fails. */
export async function installAuthorization(fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const origin = extractionUrl();
  if (!origin) return null;
  const cached = memoryToken ?? await readSlot(TOKEN_KEY);
  if (cached?.startsWith('v1.')) {
    memoryToken = cached;
    return cached;
  }
  if (!pending) pending = issueToken(origin, fetchImpl).finally(() => { pending = null; });
  return pending;
}

export async function hostedAuthHeaders(fetchImpl: typeof fetch = fetch): Promise<Record<string, string>> {
  const token = await installAuthorization(fetchImpl);
  return token ? { authorization: `Bearer ${token}` } : {};
}
