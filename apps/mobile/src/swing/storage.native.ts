import { protectedRecord } from '../protected-record.native';
import Storage from 'expo-sqlite/kv-store';
import type { StorageAdapter } from './journal';
const summarySlot = 'coopr.swing.summaries.v1';
const record = protectedRecord('swing', {
  get: () => Storage.getItemSync(summarySlot),
  set: value => Storage.setItemSync(summarySlot, value),
}, text => {
  const value: unknown = JSON.parse(text);
  if (!Array.isArray(value)) throw new Error('Invalid saved record.');
});
export const journalStore: StorageAdapter = {
  read: record.get,
  write: record.set,
  clear: () => { Storage.removeItemSync(summarySlot); },
};
