import * as SecureStore from 'expo-secure-store';
import { getRandomValues } from 'expo-crypto';
import { gcm } from '@noble/ciphers/aes.js';
import { bytesToHex, hexToBytes, utf8ToBytes, bytesToUtf8 } from '@noble/ciphers/utils.js';

type Scope = 'device' | 'round' | 'swing' | 'speech' | 'event';
type RecordIO = { get(): string | null; set(value: string): void };
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const prefix = 'coopr.v1.';

/** Only a small, device-bound key enters SecureStore. Each replacement gets a new nonce.
 * Keep existing storage synchronous so a failed save cannot look like a completed round.
 */
export function protectedRecord(scope: Scope, storage: RecordIO, validate: (text: string) => void): RecordIO {
  const slot = prefix + scope;
  const context = utf8ToBytes(slot);
  function open(raw: string): string {
    const encoded = SecureStore.getItem(slot, options);
    if (!encoded) throw new Error('Protected record is locked.');
    const bytes = hexToBytes(raw.slice(prefix.length));
    if (bytes.length < 28) throw new Error('Incomplete protected record.');
    const key = hexToBytes(encoded);
    try {
      return bytesToUtf8(gcm(key, bytes.subarray(0, 12), context).decrypt(bytes.subarray(12)));
    } finally { key.fill(0); }
  }
  function replace(text: string) {
    validate(text);
    let encoded = SecureStore.getItem(slot, options);
    if (!encoded) {
      const secret = getRandomValues(new Uint8Array(32));
      try { encoded = bytesToHex(secret); } finally { secret.fill(0); }
      SecureStore.setItem(slot, encoded, options);
      if (SecureStore.getItem(slot, options) !== encoded) throw new Error('Device key unavailable.');
    }
    const key = hexToBytes(encoded);
    const nonce = getRandomValues(new Uint8Array(12));
    try {
      const sealed = gcm(key, nonce, context).encrypt(utf8ToBytes(text));
      const next = prefix + bytesToHex(nonce) + bytesToHex(sealed);
      if (open(next) !== text) throw new Error('Protection check failed.');
      storage.set(next);
    } finally { key.fill(0); }
  }
  function read() {
    const raw = storage.get();
    if (raw === null) return null;
    if (raw.startsWith(prefix)) return open(raw);
    // Validate before converting a legacy row. Never delete or reset on failure.
    validate(raw);
    replace(raw);
    return raw;
  }
  return {
    get: read,
    set(value) {
      const current = read();
      if (current !== null) validate(current);
      replace(value);
    },
  };
}
