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

/** White yardage on the dark on-course plate. Home stays on the light tokens. */
export const CARD_INK = '#FFFFFF';
/** Translucent navy. One wash, not a solid block, so the hole picture stays visible. */
export const GLASS_ALPHA = 0.58;
export const CARD_PLATE = `rgba(11,31,58,${GLASS_ALPHA})`;

/** White type on the glass washed over a sunlit fairway. */
export function whiteOnCourseContrast(): number {
  const alpha = GLASS_ALPHA;
  const fairway = { r: 70, g: 120, b: 55 };
  const over = {
    r: Math.round(11 * alpha + fairway.r * (1 - alpha)),
    g: Math.round(31 * alpha + fairway.g * (1 - alpha)),
    b: Math.round(58 * alpha + fairway.b * (1 - alpha)),
  };
  return contrastRatio({ r: 255, g: 255, b: 255 }, over);
}

/**
 * Hole and yard type. A CSS font stack from Home is refused: React Native's
 * text rule is the `font` shorthand, and swapping that stack mid-round lets
 * the shorthand win, which paints the digits as light type on a solid tile.
 * A single loaded face is kept. Anything else stays a plain sans.
 */
export function cardNumeralStyle(face: string | null | undefined): {
  color: string;
  backgroundColor: 'transparent';
  fontWeight: '400';
  fontStyle: 'normal';
  fontFamily: string;
} {
  const family = face && !face.includes(',') && !face.includes(' ') && face !== 'System' ? face : 'sans-serif';
  return {
    color: CARD_INK,
    backgroundColor: 'transparent',
    fontWeight: '400',
    fontStyle: 'normal',
    fontFamily: family,
  };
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

/** The Score chip shows the number. It never writes par over a score that was already chosen. */
export function scoreChipTap(current: number | null, _par: number): number | null {
  return current;
}

export interface ScoreMark {
  hole: number;
  previous: number | null;
}

export function markScore(hole: number, previous: number | null): ScoreMark {
  return { hole, previous };
}

/** After the player leaves the hole, the last score stays reversible. Same hole keeps the toast instead. */
export function changeHoleLabel(mark: ScoreMark, currentHole: number): string | null {
  if (mark.hole === currentHole) return null;
  return `Change hole ${mark.hole} score`;
}

export function revertScore(strokes: readonly (number | null)[], mark: ScoreMark): (number | null)[] {
  return strokes.map((value, index) => (index === mark.hole - 1 ? mark.previous : value));
}

/** Share of the viewport not covered by the solid header or the bottom stack. */
export function imageryShare(viewportHeight: number, header = 64, bottom = 148): number {
  if (viewportHeight <= 0) return 0;
  return (viewportHeight - header - bottom) / viewportHeight;
}

/** Share of the screen that is not the top card or the peek drawer. */
export function courseShare(screenHeight: number, cardHeight: number, peekHeight: number): number {
  if (screenHeight <= 0) return 0;
  return (screenHeight - cardHeight - peekHeight) / screenHeight;
}
