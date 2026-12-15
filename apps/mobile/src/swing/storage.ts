import type { StorageAdapter } from './journal';
const key = 'coopr.swing.summaries.v1';
export const journalStore: StorageAdapter = {
  read: () => globalThis.localStorage.getItem(key),
  write: (s) => globalThis.localStorage.setItem(key, s),
  clear: () => globalThis.localStorage.removeItem(key),
};
