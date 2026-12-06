import { nextRoundRevision } from './round-revision';
import type { HighCedarsTee } from '@coopr/course';
import { readDevice, updateDevice } from './device-store';
import type { HighCedarsOpenRound } from './device/snapshot';

export function readHighCedarsOpen(): HighCedarsOpenRound | null {
  return readDevice().highCedarsOpen;
}

export function saveHighCedarsOpen(round: HighCedarsOpenRound): void {
  updateDevice((snap) => ({ ...snap, highCedarsOpen: { ...round, revision: round.revision ?? nextRoundRevision(snap.highCedarsOpen?.revision) } }));
}

export function clearHighCedarsOpen(): void {
  updateDevice((snap) => (snap.highCedarsOpen ? { ...snap, highCedarsOpen: null } : snap));
}

export function highCedarsTee(value: string | undefined): HighCedarsTee {
  return value === 'blue' || value === 'white' || value === 'gold' || value === 'red' ? value : 'white';
}
