/** Hole order for a shotgun. Hole 10 plays 10 through 18, then 1 through 9. */
export function shotgunOrder(start: number | null): number[] {
  const first = start != null && start >= 1 && start <= 18 ? Math.trunc(start) : 1;
  return Array.from({ length: 18 }, (_, index) => ((first - 1 + index) % 18) + 1);
}

/** The next hole in the shotgun, or null when the loop is complete. */
export function nextShotgunHole(current: number, start: number | null, dir: 'next' | 'prev'): number | null {
  const order = shotgunOrder(start);
  const index = order.indexOf(current);
  if (index < 0) return order[0] ?? 1;
  if (dir === 'next') return index >= order.length - 1 ? null : order[index + 1] ?? null;
  return index <= 0 ? null : order[index - 1] ?? null;
}

/**
 * No score yet: the switch becomes the start, so the round is 18 holes ending on the hole before N.
 * Scores already in: only the current hole moves. The original start still has to be played out.
 */
export function acceptTeeSwitch(scores: readonly (number | null)[], start: number, offer: number): { start: number; hole: number; last: number } {
  const scored = scores.some((value) => value != null);
  const nextStart = scored ? start : offer;
  const order = shotgunOrder(nextStart);
  return { start: nextStart, hole: offer, last: order[17] ?? 18 };
}

/** The hole the team is on: the next unscored hole in shotgun order, or the last hole when the card is full. */
export function currentPlayingHole(start: number | null, scores: readonly (number | null)[]): number {
  const open = unscoredHoles(scores, start);
  if (open[0] != null) return open[0];
  const order = shotgunOrder(start);
  return order[order.length - 1] ?? 1;
}

export function unscoredHoles(scores: readonly (number | null)[], start: number | null): number[] {
  return shotgunOrder(start).filter((hole) => scores[hole - 1] == null);
}

/** The next hole in the round that does not have a score. Scored holes are skipped. Null when the card is full. */
export function nextUnscoredHole(current: number, start: number | null, scores: readonly (number | null)[]): number | null {
  const order = shotgunOrder(start);
  const index = order.indexOf(current);
  const from = index < 0 ? 0 : index;
  for (let step = 1; step <= order.length; step += 1) {
    const hole = order[(from + step) % order.length];
    if (hole == null || hole === current) return null;
    if (scores[hole - 1] == null) return hole;
  }
  return null;
}

/** Finish is on the hole in hand once it is the only one left, or the card is already full. */
export function readyToFinish(current: number, start: number | null, scores: readonly (number | null)[]): boolean {
  const open = unscoredHoles(scores, start);
  return open.length === 0 || (open.length === 1 && open[0] === current);
}

export function finishBlocked(scores: readonly (number | null)[], start: number | null): { ok: true } | { ok: false; open: number[] } {
  const open = unscoredHoles(scores, start);
  if (open.length === 0) return { ok: true };
  return { ok: false, open };
}

export function viewerScoreMessage(scorerName: string): string {
  const name = scorerName.trim() || 'the scorer';
  return `Only ${name} can post scores`;
}

export function mulliganRejectedMessage(max: number, scope: 'team' | 'player'): string {
  if (scope === 'player') return `That player has used ${max} mulligans.`;
  return `This team has used its ${max} mulligans.`;
}
