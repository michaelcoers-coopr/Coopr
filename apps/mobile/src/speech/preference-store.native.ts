import { protectedRecord } from '../protected-record.native';
import Storage from 'expo-sqlite/kv-store';
const key = 'coopr.speech.v1';
const record = protectedRecord('speech', {
  get: () => Storage.getItemSync(key),
  set: value => Storage.setItemSync(key, value),
}, text => {
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid saved record.');
});
export const voiceStore = {
  read: record.get,
  write: record.set,
  clear: () => { Storage.removeItemSync(key); },
};
