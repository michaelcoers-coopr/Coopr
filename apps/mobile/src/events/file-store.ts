import { existsSync, rmdirSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEventStore, type EventStore } from './store';
import type { StoredEvent } from './types';

/** Local only. Serialize compare + rename across handles and processes.
 * A crash can leave the lock directory behind. Fail closed until inspected. */
export function openFileEventStore(file: string): EventStore {
  const read = () => existsSync(file) ? readFileSync(file, 'utf8') : null;
  let original = read();
  function restore() {
    const saved = original === null ? [] : JSON.parse(original).events as StoredEvent[];
    if (!Array.isArray(saved)) throw new Error('Invalid event file');
    store.load(saved);
  }
  const store = createEventStore({
    onChange(events) {
      const lock = file + '.lock';
      try {
        mkdirSync(dirname(file), { recursive: true });
        mkdirSync(lock);
        try {
          if (read() !== original) throw new Error('Event file changed');
          const temp = file + '.' + process.pid + '.tmp';
          const next = JSON.stringify({ events });
          writeFileSync(temp, next);
          renameSync(temp, file);
          original = next;
        } finally {
          rmdirSync(lock);
        }
      } catch (error) {
        restore();
        throw error;
      }
    },
  });
  restore();
  return store;
}

function defaultFile(): string {
  const override = process.env.COOPR_EVENT_STORE?.trim();
  if (override) return override;
  const here = dirname(fileURLToPath(import.meta.url));
  return join(here, '..', '..', '.data', 'charity-events.json');
}

export function eventStore(): EventStore {
  const store = openFileEventStore(defaultFile());
  store.ensureDemo();
  return store;
}
