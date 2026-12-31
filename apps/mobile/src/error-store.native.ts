import { openDatabaseSync } from 'expo-sqlite';

export interface ErrorStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function open() {
  const db = openDatabaseSync('coopr-errors.db');
  db.execSync('CREATE TABLE IF NOT EXISTS error_state (slot TEXT PRIMARY KEY, data TEXT NOT NULL)');
  return {
    getItem(slot: string): string | null {
      return db.getFirstSync<{ data: string }>('SELECT data FROM error_state WHERE slot = ?', slot)?.data ?? null;
    },
    setItem(slot: string, value: string) {
      db.runSync('INSERT OR REPLACE INTO error_state (slot, data) VALUES (?, ?)', slot, value);
    },
  };
}

let disk: ReturnType<typeof open> | undefined;

/** Crash queue stays on this phone until the caddie host accepts it. */
export function errorStorage(): ErrorStorage {
  try {
    disk ??= open();
    return disk;
  } catch {
    const memory = new Map<string, string>();
    return {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => {
        memory.set(key, value);
      },
    };
  }
}

export function resetErrorMemoryForTests(): void {
  disk = undefined;
}
