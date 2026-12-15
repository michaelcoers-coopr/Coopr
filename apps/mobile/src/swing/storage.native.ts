import Storage from 'expo-sqlite/kv-store';
import type { StorageAdapter } from './journal';
const key = 'coopr.swing.summaries.v1';
export const journalStore: StorageAdapter = {
  read: () => Storage.getItemSync(key),
  write: (s) => Storage.setItemSync(key, s),
  clear: () => {
    Storage.removeItemSync(key);
  },
};
