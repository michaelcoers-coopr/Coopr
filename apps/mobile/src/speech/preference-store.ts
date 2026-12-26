const key = 'coopr.speech.v1';
export const voiceStore = {
  read: () => globalThis.localStorage.getItem(key),
  write: (text: string) => globalThis.localStorage.setItem(key, text),
  clear: () => globalThis.localStorage.removeItem(key),
};
