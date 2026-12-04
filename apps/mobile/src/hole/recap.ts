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
