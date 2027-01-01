import Storage from 'expo-sqlite/kv-store';

const key = 'coopr.speech.mute';

export const muteStore = {
  read: () => Storage.getItemSync(key),
  write: (value: string) => {
    Storage.setItemSync(key, value);
  },
};
