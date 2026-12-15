import type { StorageAdapter } from './journal';
const summarySlot = 'coopr.swing.summaries.v1';
export const journalStore: StorageAdapter = {
  read: () => globalThis.localStorage.getItem(summarySlot),
  write: (s) => globalThis.localStorage.setItem(summarySlot, s),
  clear: () => globalThis.localStorage.removeItem(summarySlot),
};
