export interface RecapHole {
  number: number;
  par: number;
  strokes: number | null;
}

export interface Recap {
  /** Sum of holes that have a score. Null when none do. */
  gross: number | null;
  /** Versus par on those same holes. Null when none do. */
  toPar: number | null;
  scored: number;
  rows: { number: number; par: number; strokes: number | null }[];
}

/** Only entered scores count. A blank hole stays blank. */
export function roundRecap(holes: readonly RecapHole[]): Recap {
  const scored = holes.filter((hole) => hole.strokes != null);
  const gross = scored.reduce((sum, hole) => sum + (hole.strokes as number), 0);
  const toPar = scored.reduce((sum, hole) => sum + (hole.strokes as number) - hole.par, 0);
  return {
    gross: scored.length === 0 ? null : gross,
    toPar: scored.length === 0 ? null : toPar,
    scored: scored.length,
    rows: holes.map((hole) => ({ number: hole.number, par: hole.par, strokes: hole.strokes })),
  };
}

export function toParLabel(value: number): string {
  if (value === 0) return 'E';
  return value > 0 ? `+${value}` : String(value);
}

/** Only scored holes participate. Ties keep the first highlight. */
export function roundMoment(card: Recap): string {
  let run = 0, longest = 0, end = 0, last = 0;
  let best: RecapHole | undefined;
  for (const row of card.rows) {
    const delta = row.strokes == null ? null : row.strokes - row.par;
    if (delta != null && delta < 0 && (!best || delta < best.strokes! - best.par)) best = row;
    run = delta === 0 ? (row.number === last + 1 ? run + 1 : 1) : 0;
    if (run > longest) { longest = run; end = row.number; }
    last = row.number;
  }
  if (best) return (best.strokes === 1 ? 'Ace' : best.par - best.strokes! === 1 ? 'Birdie' :
    (best.par - best.strokes!) + ' under par') + ' on hole ' + best.number;
  if (longest > 1) return longest + ' straight pars · ' + (end - longest + 1) + '–' + end;
  if (longest) return 'Par on hole ' + end;
  return card.scored ? card.scored + ' of ' + card.rows.length + ' scored' : 'No scores';
}
