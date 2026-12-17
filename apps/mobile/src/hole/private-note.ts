import { adviceMode } from '@coopr/engine';
import type { DeviceSnapshot } from '../device/snapshot';

export type NoteBook = Record<number, string>;
export type CourseSlot = 'auburnOpen' | 'highCedarsOpen';
export const NOTE_LIMIT = 500;

export function characters(text: string): number {
  if (typeof Intl.Segmenter !== 'function') return Array.from(text).length;
  return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)).length;
}

// A separate storage ceiling keeps pathological combining sequences bounded.
// Parsing doesn't depend on the device's installed Unicode segmentation data.
export function parseNotes(raw: unknown): { privateNotes?: NoteBook } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const privateNotes: NoteBook = {};
  for (const [key, value] of Object.entries(raw)) {
    if (/^([1-9]|1[0-8])$/.test(key) && typeof value === 'string' && value.length <= 4096) {
      privateNotes[Number(key)] = value;
    }
  }
  return { privateNotes };
}

export function changeNote(snapshot: DeviceSnapshot, slot: CourseSlot, hole: number, original: string, text: string): DeviceSnapshot {
  const open = snapshot[slot];
  if (!open || open.hole !== hole || (open.privateNotes?.[hole] ?? '') !== original ||
      !open.advicePolicy || adviceMode(open.advicePolicy) !== 'practice' || text.length > 4096 || characters(text) > NOTE_LIMIT) {
    throw new Error('Reopen the current hole before editing.');
  }
  const privateNotes = { ...open.privateNotes };
  if (text.trim()) privateNotes[hole] = text;
  else delete privateNotes[hole];
  return { ...snapshot, [slot]: { ...open, privateNotes } };
}
