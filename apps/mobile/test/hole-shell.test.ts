import { describe, expect, it } from 'vitest';
import { drawerStops } from '@coopr/course';
import { courseShare, navyOnFrostContrast, strokesForTap } from '../src/hole/model';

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
