import type { SwingMemory } from '@coopr/swing';
import { webStore } from '../web-storage';

/** Tendencies only. The clip is never written here. */
export const SWING_MEMORY_KEY = 'coopr.swing.v1';
/** The 13+ answer. Not a video, and not a tendency. */
export const SWING_AGE_KEY = 'coopr.swing.age.v1';

function parse(raw: string | null): SwingMemory | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<SwingMemory>;
    if (typeof value.line !== 'string' && value.line !== null) return null;
    return {
      line: typeof value.line === 'string' ? value.line : null,
      flaws: Array.isArray(value.flaws) ? value.flaws.filter((item): item is SwingMemory['flaws'][number] => item === 'reverse-pivot' || item === 'early-extension' || item === 'head-drift') : [],
      updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : null,
    };
  } catch {
    return null;
  }
}

export function readSwingMemory(): SwingMemory | null {
  return parse(webStore()?.getItem(SWING_MEMORY_KEY) ?? null);
}

export function readSwingTendency(): string | null {
  return readSwingMemory()?.line ?? null;
}

export function writeSwingMemory(memory: SwingMemory): void {
  const store = webStore();
  if (!store) return;
  store.setItem(SWING_MEMORY_KEY, JSON.stringify({ line: memory.line, flaws: memory.flaws, updatedAt: memory.updatedAt }));
}

export function readAgeGate(): boolean | null {
  const raw = webStore()?.getItem(SWING_AGE_KEY);
  if (raw === 'yes') return true;
  if (raw === 'no') return false;
  return null;
}

export function writeAgeGate(allowed: boolean): void {
  const store = webStore();
  if (!store) return;
  store.setItem(SWING_AGE_KEY, allowed ? 'yes' : 'no');
}
