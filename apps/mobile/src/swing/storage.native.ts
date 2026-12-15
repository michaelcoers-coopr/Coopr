import Storage from 'expo-sqlite/kv-store';
import type { StorageAdapter } from './journal';
const summarySlot = 'coopr.swing.summaries.v1';
export const journalStore: StorageAdapter = {
  read: () => Storage.getItemSync(summarySlot),
  write: (s) => Storage.setItemSync(summarySlot, s),
  clear: () => {
    Storage.removeItemSync(summarySlot);
  },
};
