import type { StoredRound } from '../analysis/from-round';

export function newestFirst(archive: readonly StoredRound[]) {
  return archive.filter((round) => round.id !== 'open').reverse();
}

export function scorecardSummary(holes: StoredRound['holes']) {
  const played = holes.filter((h) => h.strokes != null && Number.isFinite(h.strokes));
  const gross = played.length ? played.reduce((sum, h) => sum + h.strokes!, 0) : null;
  const par =
    played.length && played.every((h) => h.par != null && Number.isFinite(h.par))
      ? played.reduce((sum, h) => sum + h.par!, 0)
      : null;
  return { count: played.length, gross, par, versus: gross != null && par != null ? gross - par : null };
}

export function scorecardNines(round: StoredRound) {
  const holes = round.holes.slice(0, 18);
  return [1, 10]
    .map((start) => {
      const rows = holes
        .filter((h) => h.number >= start && h.number < start + 9)
        .sort((a, b) => a.number - b.number);
      return { title: start === 1 ? 'Front 9' : 'Back 9', rows, ...scorecardSummary(rows) };
    })
    .filter((nine) => nine.rows.length > 0);
}
