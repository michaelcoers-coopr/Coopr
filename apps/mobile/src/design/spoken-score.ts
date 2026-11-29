/**
 * A spoken or typed score. Only a whole phrase counts, so a caddie question
 * that mentions par is not saved as a score.
 */
export function spokenStrokes(phrase: string, par: number): number | null {
  const text = phrase.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!text || !Number.isFinite(par)) return null;
  const holePar = Math.round(par);
  if (text === 'par') return holePar;
  if (text === 'birdie') return Math.max(1, holePar - 1);
  if (text === 'bogey' || text === 'bogie') return holePar + 1;
  if (text === 'double bogey' || text === 'double bogie') return holePar + 2;
  const made = text.match(/\b(?:made|scored|shot)\s+(?:a\s+)?(\d{1,2})\b/);
  if (made && !/\b(?:what|which|how|where|why|club)\b/.test(text)) {
    const spoken = Number(made[1]);
    if (spoken >= 1 && spoken <= 20) return spoken;
    return null;
  }
  if (!/^\d{1,2}$/.test(text)) return null;
  const strokes = Number(text);
  if (strokes < 1 || strokes > 20) return null;
  return strokes;
}

export function spokenConfirm(phrase: string, par: number): string | null {
  const strokes = spokenStrokes(phrase, par);
  if (strokes == null) return null;
  return `Save ${strokes}?`;
}

export function scoreName(strokes: number, par: number | null): string | null {
  if (par == null || !Number.isFinite(par)) return null;
  const diff = Math.round(strokes) - Math.round(par);
  if (diff === 0) return 'Par';
  if (diff === -1) return 'Birdie';
  if (diff === -2) return 'Eagle';
  if (diff <= -3) return 'Better';
  if (diff === 1) return 'Bogey';
  if (diff === 2) return 'Double bogey';
  return null;
}

/** One save control. Par is the one-tap label. Any other number names the result. */
export function saveButtonLabel(strokes: number, par: number | null, finish: boolean): string {
  const name = scoreName(strokes, par);
  if (finish && par != null && strokes === Math.round(par)) return 'Finish · Par';
  if (finish) return name ? `Finish · Save ${strokes} · ${name}` : `Finish · Save ${strokes}`;
  if (par != null && strokes === Math.round(par)) return 'Par';
  return name ? `Save ${strokes} · ${name}` : `Save ${strokes}`;
}

/** What the undo toast says after a dock save. A par-3 4 is a bogey, not a par. */
export function scoreSavedLabel(strokes: number, par: number | null): string {
  if (par == null || !Number.isFinite(par)) return `${strokes} saved`;
  const diff = Math.round(strokes) - Math.round(par);
  if (diff === 0) return 'Par saved';
  if (diff === -1) return 'Birdie saved';
  if (diff === -2) return 'Eagle saved';
  if (diff === 1) return 'Bogey saved';
  if (diff === 2) return 'Double bogey saved';
  return `${strokes} saved`;
}
