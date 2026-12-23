import { openDatabaseSync } from 'expo-sqlite';
import { protectedRecord } from '../protected-record.native';

function open() {
  const db = openDatabaseSync('coopr-events.db');
  db.execSync('CREATE TABLE IF NOT EXISTS event_state (slot TEXT PRIMARY KEY, data TEXT NOT NULL)');
  function record(slot: string) {
    return protectedRecord('event', {
      get: () => db.getFirstSync<{data: string}>('SELECT data FROM event_state WHERE slot = ?', slot)?.data ?? null,
      set: value => { db.runSync('INSERT OR REPLACE INTO event_state (slot,data) VALUES (?,?)', slot, value); },
    }, text => { if (JSON.parse(text).slot !== slot) throw new Error('Invalid event slot'); });
  }
  return {
    getItem(slot: string): string | null {
      const text = record(slot).get();
      if (!text) return null;
      const saved = JSON.parse(text);
      if (saved.slot !== slot || typeof saved.value !== 'string') throw new Error('Invalid event data');
      return saved.value;
    },
    setItem(slot: string, value: string) {
      record(slot).set(JSON.stringify({slot, value}));
    },
  };
}
let disk: ReturnType<typeof open> | undefined;
export function eventStorage() {
  return disk ??= open();
}
