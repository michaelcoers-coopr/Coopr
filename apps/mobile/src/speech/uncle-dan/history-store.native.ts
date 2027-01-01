import Storage from 'expo-sqlite/kv-store';

const key = 'coopr.uncle-dan.history.v1';

export const historyStore = {
  read: () => Storage.getItemSync(key),
  write: (value: string) => {
    Storage.setItemSync(key, value);
  },
};
