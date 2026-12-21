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

/** The first 1A–18B slot no team is using. */
export function nextOpenStart(groups: readonly { startingHole: number | null; startWave?: StartWave | null }[]): ShotgunStart | null {
  const used = new Set(groups.map((group) => startLabel(group.startingHole, group.startWave ?? null)));
  return shotgunStarts(36).find((slot) => !used.has(slot.label)) ?? null;
}

/** Labels shared by two teams, such as 12A. A shared hole with A and B is not a duplicate. */
export function duplicateStartLabels(groups: readonly { startingHole: number | null; startWave?: StartWave | null }[]): string[] {
  const counts = new Map<string, number>();
  for (const group of groups) {
    const label = startLabel(group.startingHole, group.startWave ?? null);
    if (!label) continue;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()].filter(([, count]) => count > 1).map(([label]) => label);
}
