import Storage from 'expo-sqlite/kv-store';
const key = 'coopr.speech.v1';
export const voiceStore = {
  read: () => Storage.getItemSync(key),
  write: (text: string) => Storage.setItemSync(key, text),
  clear: () => Storage.removeItemSync(key),
};
