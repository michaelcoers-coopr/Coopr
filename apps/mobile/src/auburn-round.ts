import { stricterAdvicePolicy } from '@coopr/engine';
import type { AuburnTee } from '@coopr/course';
import { readDevice, updateDevice } from './device-store';
import type { AuburnOpenRound } from './device/snapshot';

export function readAuburnOpen(): AuburnOpenRound | null {
  return readDevice().auburnOpen;
}

export function saveAuburnOpen(round: AuburnOpenRound): void {
  updateDevice((snap) => {
    const advicePolicy = stricterAdvicePolicy(snap.auburnOpen?.advicePolicy, round.advicePolicy);
    return { ...snap, auburnOpen: { ...(snap.auburnOpen?.privateNotes && (!round.id || round.id === snap.auburnOpen.id) ? { privateNotes: snap.auburnOpen.privateNotes } : {}), ...round, ...(advicePolicy ? { advicePolicy } : {}) } };
  });
}

export function clearAuburnOpen(): void {
  updateDevice((snap) => (snap.auburnOpen ? { ...snap, auburnOpen: null } : snap));
}

export function auburnTee(value: string | undefined): AuburnTee {
  return value === 'blue' || value === 'gold' || value === 'white' ? value : 'white';
}
