import { describe, expect, it } from 'vitest';
import { font, play } from '@coopr/tokens';
import { drawerStops } from '@coopr/course';
import { CARD_INK, CARD_PLATE, cardNumeralStyle, changeHoleLabel, courseShare, markScore, navyOnFrostContrast, revertScore, scoreChipTap, strokesForTap } from '../src/hole/model';

describe('course-first hole shell', () => {
  it('keeps navy on the frost at least 7:1, including over a black hole', () => {
    expect(navyOnFrostContrast()).toBeGreaterThanOrEqual(7);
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

  it('keeps hole numerals navy on the frost, never the dark-glass face', () => {
    const loaded = cardNumeralStyle('BebasNeue');
    const fallen = cardNumeralStyle(font.family);
    expect(loaded.color).toBe(CARD_INK);
    expect(loaded.backgroundColor).toBe('transparent');
    expect(loaded.fontFamily).toBe('BebasNeue');
    expect(fallen.fontFamily).toBe('sans-serif');
    expect(fallen.color).not.toBe(play.ink);
    expect(CARD_PLATE.startsWith('rgba(255,255,255,')).toBe(true);
    expect(CARD_PLATE).not.toContain('4,10,24');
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
