import { nextRoundRevision } from './round-revision';
import { useSyncExternalStore } from 'react';
import type { StoredRound } from './analysis/from-round';
import { deviceSaveFailed, subscribeDevice, tryUpdateDevice } from './device-store';
import { appendCompletedRound, type HighCedarsOpenRound } from './device/snapshot';

export function useRoundSaveFailed(): boolean {
  return useSyncExternalStore(subscribeDevice, deviceSaveFailed, () => false);
}

/** Archive and clear only this course in one confirmed write. A failed write keeps Resume intact. */
export function finishPersonalRound(course: 'auburn' | 'high-cedars', round: StoredRound | null): boolean {
  return tryUpdateDevice((snapshot) => {
    const open = course === 'auburn' ? snapshot.auburnOpen : snapshot.highCedarsOpen;
    const notes = open?.id === round?.id ? open?.privateNotes : undefined;
    const next = round ? appendCompletedRound(snapshot, notes ? { ...round, privateNotes: notes } : round) : snapshot;
    return course === 'auburn' ? { ...next, auburnOpen: null } : { ...next, highCedarsOpen: null };
  });
}

/** Keep a durable Resume copy until both stores confirm the finish. */
export async function finishHighCedarsRound(
  open: HighCedarsOpenRound,
  round: StoredRound | null,
  clearLegacyScores: (commit: () => boolean) => Promise<boolean>,
): Promise<boolean> {
  if (!tryUpdateDevice((snapshot) => ({ ...snapshot, highCedarsOpen: { ...open, revision: nextRoundRevision(open.revision, snapshot.highCedarsOpen?.revision) } }))) return false;
  try {
    return await clearLegacyScores(() => finishPersonalRound('high-cedars', round));
  } catch {
    return false;
  }
}
