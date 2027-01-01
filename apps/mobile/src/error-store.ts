import { webStore } from './web-storage';

export interface ErrorStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const memory = new Map<string, string>();

const memoryStore: ErrorStorage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => {
    memory.set(key, value);
  },
};

/** Web uses localStorage. Tests and a missing store fall back to memory. */
export function errorStorage(): ErrorStorage {
  const disk = webStore();
  if (!disk) return memoryStore;
  return {
    getItem: (key) => {
      try {
        return disk.getItem(key);
      } catch {
        return memoryStore.getItem(key);
      }
    },
    setItem: (key, value) => {
      try {
        disk.setItem(key, value);
      } catch {
        memoryStore.setItem(key, value);
      }
    },
  };
}

export function resetErrorMemoryForTests(): void {
  memory.clear();
}
