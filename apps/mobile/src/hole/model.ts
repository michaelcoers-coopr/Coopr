/** Light frost. White at 0.78 over black is the darkest panel navy text can sit on. */
export const FROST_ALPHA = 0.78;
export const NAVY = { r: 11, g: 31, b: 58 } as const;

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function luminance(r: number, g: number, b: number): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }): number {
  const left = luminance(a.r, a.g, a.b);
  const right = luminance(b.r, b.g, b.b);
  const [hi, lo] = left > right ? [left, right] : [right, left];
  return (hi + 0.05) / (lo + 0.05);
}

/** White frost over pure black. Navy on this gray is the worst sunlit case. */
export function frostBackingOverBlack(alpha = FROST_ALPHA): { r: number; g: number; b: number } {
  const v = Math.round(255 * alpha);
  return { r: v, g: v, b: v };
}

export function navyOnFrostContrast(): number {
  return contrastRatio(NAVY, frostBackingOverBlack());
}

export type ScoreTap = 'birdie' | 'par' | 'bogey' | 'down' | 'up';

/** One tap relative to par. Birdie is one under, bogey one over. Never below 1. */
export function strokesForTap(current: number | null, par: number, tap: ScoreTap): number {
  if (tap === 'birdie') return Math.max(1, par - 1);
  if (tap === 'bogey') return par + 1;
  if (tap === 'par') return par;
  const base = current ?? par;
  if (tap === 'down') return Math.max(1, base - 1);
  return Math.min(15, base + 1);
}

/** Share of the screen that is not the top card or the peek drawer. */
export function courseShare(screenHeight: number, cardHeight: number, peekHeight: number): number {
  if (screenHeight <= 0) return 0;
  return (screenHeight - cardHeight - peekHeight) / screenHeight;
}
