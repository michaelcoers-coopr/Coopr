const key = 'coopr.speech.mute';

export const muteStore = {
  read: () => {
    try {
      return globalThis.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  write: (value: string) => {
    globalThis.localStorage.setItem(key, value);
  },
};
