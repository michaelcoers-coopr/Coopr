import { stricterAdvicePolicy } from '@coopr/engine';
import { nextRoundRevision } from './round-revision';
import type { HighCedarsTee } from '@coopr/course';
import { readDevice, updateDevice } from './device-store';
import type { HighCedarsOpenRound } from './device/snapshot';

export function readHighCedarsOpen(): HighCedarsOpenRound | null {
  return readDevice().highCedarsOpen;
}

export function saveHighCedarsOpen(round: HighCedarsOpenRound): void {
  updateDevice((snap) => {
    const previous = snap.highCedarsOpen;
    const differentRound = previous?.id && round.id && previous.id !== round.id;
    const advicePolicy = stricterAdvicePolicy(differentRound ? undefined : previous?.advicePolicy, round.advicePolicy);
    return { ...snap, highCedarsOpen: {
      ...round, ...(!differentRound && previous?.privateNotes ? { privateNotes: previous.privateNotes } : {}), ...(advicePolicy ? { advicePolicy } : {}),
      revision: round.revision ?? nextRoundRevision(previous?.revision),
    } };
  });
}

export function clearHighCedarsOpen(): void {
  updateDevice((snap) => (snap.highCedarsOpen ? { ...snap, highCedarsOpen: null } : snap));
}

export function highCedarsTee(value: string | undefined): HighCedarsTee {
  return value === 'blue' || value === 'white' || value === 'gold' || value === 'red' ? value : 'white';
}
