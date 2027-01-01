const key = 'coopr.uncle-dan.history.v1';

export const historyStore = {
  read: () => {
    try {
      return globalThis.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  write: (value: string) => {
    try {
      globalThis.localStorage.setItem(key, value);
    } catch {
      /* History still applies for this session. */
    }
  },
};
