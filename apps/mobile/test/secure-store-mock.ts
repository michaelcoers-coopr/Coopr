import { vi } from 'vitest';
export const vault = new Map<string,string>();
vi.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  getItem: (id: string) => vault.get(id) ?? null,
  setItem: (id: string, value: string) => { vault.set(id, value); },
}));
vi.mock('expo-crypto', () => ({ getRandomValues: (bytes: Uint8Array) => crypto.getRandomValues(bytes) }));
