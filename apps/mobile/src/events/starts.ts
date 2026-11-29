export type StartWave = 'A' | 'B';

export interface ShotgunStart {
  hole: number;
  wave: StartWave;
  label: string;
}

/** 36 teams on 18 holes: 1A through 18A, then 1B through 18B, in import order. */
export function shotgunStarts(count: number): ShotgunStart[] {
  const teams = Math.max(0, Math.trunc(count));
  return Array.from({ length: teams }, (_, index) => {
    const hole = (index % 18) + 1;
    const wave: StartWave = Math.floor(index / 18) % 2 === 0 ? 'A' : 'B';
    return { hole, wave, label: `${hole}${wave}` };
  });
}

export function startLabel(hole: number | null | undefined, wave?: StartWave | null): string {
  if (hole == null) return '';
  return `${hole}${wave ?? ''}`;
}
