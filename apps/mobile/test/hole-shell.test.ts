import { describe, expect, it } from 'vitest';
import { font, play } from '@coopr/tokens';
import { drawerStops } from '@coopr/course';
import { CARD_INK, CARD_PLATE, cardNumeralStyle, changeHoleLabel, contrastRatio, courseShare, imageryShare, markScore, revertScore, scoreChipTap, strokesForTap, whiteOnCourseContrast } from '../src/hole/model';

describe('course-first hole shell', () => {
  it('keeps white yardage at least 7:1 on the glass over a sunlit fairway', () => {
    expect(whiteOnCourseContrast()).toBeGreaterThanOrEqual(7);
  });

  it('scores in one tap relative to par and can undo back to the previous number', () => {
    expect(strokesForTap(null, 4, 'birdie')).toBe(3);
    expect(strokesForTap(null, 4, 'par')).toBe(4);
    expect(strokesForTap(null, 4, 'bogey')).toBe(5);
    expect(strokesForTap(null, 3, 'birdie')).toBe(2);
    expect(strokesForTap(4, 4, 'down')).toBe(3);
    expect(strokesForTap(4, 4, 'up')).toBe(5);
    const before = 6;
    const next = strokesForTap(before, 4, 'par');
    expect(next).toBe(4);
    expect(before).toBe(6);
  });

  it('keeps a second birdie tap on birdie, and keeps Score from writing par', () => {
    const once = strokesForTap(null, 4, 'birdie');
    expect(strokesForTap(once, 4, 'birdie')).toBe(once);
    expect(once).toBe(3);
    expect(scoreChipTap(once, 4)).toBe(3);
    expect(scoreChipTap(null, 4)).toBeNull();
  });

  it('can change the previous hole after the player has walked on', () => {
    const strokes = [4, null];
    const mark = markScore(1, null);
    expect(changeHoleLabel(mark, 1)).toBeNull();
    expect(changeHoleLabel(mark, 2)).toBe('Change hole 1 score');
    expect(revertScore(strokes, mark)).toEqual([null, null]);
  });

  it('keeps hole numerals white on the dark plate', () => {
    const loaded = cardNumeralStyle('BebasNeue');
    const fallen = cardNumeralStyle(font.family);
    expect(loaded.color).toBe('#FFFFFF');
    expect(loaded.color).toBe(CARD_INK);
    expect(loaded.backgroundColor).toBe('transparent');
    expect(loaded.fontFamily).toBe('BebasNeue');
    expect(fallen.fontFamily).toBe('sans-serif');
    expect(CARD_PLATE.startsWith('rgba(11,31,58,')).toBe(true);
    expect(play.ink).not.toBe(loaded.color);
  });

  it('keeps the picture at least 60% of the default viewport', () => {
    expect(imageryShare(568)).toBeGreaterThanOrEqual(0.6);
    expect(imageryShare(844)).toBeGreaterThanOrEqual(0.6);
    expect(imageryShare(932)).toBeGreaterThanOrEqual(0.6);
  });

  it('keeps the yardage scrim and the caddie wash at least 7:1 for white type over a white photo', () => {
    const white = { r: 255, g: 255, b: 255 };
    const scrim = { r: Math.round(4 * 0.88 + 255 * 0.12), g: Math.round(10 * 0.88 + 255 * 0.12), b: Math.round(24 * 0.88 + 255 * 0.12) };
    const card = { r: Math.round(4 * 0.92 + 255 * 0.08), g: Math.round(10 * 0.92 + 255 * 0.08), b: Math.round(24 * 0.92 + 255 * 0.08) };
    const lime = { r: 138, g: 201, b: 38 };
    expect(contrastRatio(white, scrim)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(lime, scrim)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(white, card)).toBeGreaterThanOrEqual(7);
  });

  it('keeps dock labels at least 7:1 on the solid buttons', () => {
    const navy = { r: 11, g: 31, b: 58 };
    const white = { r: 255, g: 255, b: 255 };
    const lime = { r: 138, g: 201, b: 38 };
    expect(contrastRatio(white, navy)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(navy, lime)).toBeGreaterThanOrEqual(7);
  });

  it('leaves at least 55% of a short phone for the course when peek is capped', () => {
    const screen = 568;
    const card = 76;
    const peek = drawerStops(screen, 160).peek;
    expect(peek).toBeLessThanOrEqual(screen * 0.4);
    expect(courseShare(screen, card, peek)).toBeGreaterThanOrEqual(0.55);
    expect(courseShare(844, card, drawerStops(844, 220).peek)).toBeGreaterThanOrEqual(0.55);
    expect(courseShare(932, card, drawerStops(932, 220).peek)).toBeGreaterThanOrEqual(0.55);
  });
});
