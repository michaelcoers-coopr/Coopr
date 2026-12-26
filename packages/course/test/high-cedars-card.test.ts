import { describe, expect, it } from 'vitest';
import { HIGH_CEDARS_GOLD_PRINTED_TOTAL, highCedarsCourse, highCedarsPlan, highCedarsTees } from '../src/high-cedars-course';
import { buildPlayLines } from '../src/lines';

const card = {
  blue: [501, 204, 336, 429, 549, 360, 354, 178, 424, 525, 190, 386, 171, 360, 340, 415, 386, 539],
  white: [484, 195, 299, 399, 524, 314, 333, 170, 405, 517, 168, 373, 148, 336, 306, 405, 370, 514],
  gold: [416, 171, 292, 325, 431, 305, 288, 168, 380, 485, 152, 346, 132, 330, 297, 315, 311, 433],
  red: [410, 163, 251, 318, 419, 301, 276, 163, 362, 475, 148, 335, 126, 251, 271, 303, 300, 423],
  par: [5, 3, 4, 4, 5, 4, 4, 3, 4, 5, 3, 4, 3, 4, 4, 4, 4, 5],
  men: [7, 9, 15, 3, 5, 11, 13, 17, 1, 4, 16, 8, 18, 12, 14, 2, 10, 6],
  redSi: [9, 11, 7, 5, 1, 13, 17, 15, 3, 2, 12, 6, 18, 16, 14, 10, 8, 4],
};

describe('High Cedars scorecard and geometry', () => {
  it('matches the 2019 club card on every hole', () => {
    expect(highCedarsCourse.holes).toHaveLength(18);
    expect(highCedarsCourse.holes.reduce((sum, hole) => sum + hole.par, 0)).toBe(72);
    for (const [index, hole] of highCedarsCourse.holes.entries()) {
      expect(hole.par).toBe(card.par[index]);
      expect(hole.yards.blue).toBe(card.blue[index]);
      expect(hole.yards.white).toBe(card.white[index]);
      expect(hole.yards.gold).toBe(card.gold[index]);
      expect(hole.yards.red).toBe(card.red[index]);
      expect(hole.strokeIndex).toBe(card.men[index]);
      expect(hole.strokeIndexRed).toBe(card.redSi[index]);
      expect(hole.elevationFt).toBeNull();
      if (!hole.lineMissing) {
        expect(highCedarsPlan(hole.hole)?.line.length).toBeGreaterThan(1);
        expect(hole.lineYd).toBeGreaterThan(50);
      }
      if (!hole.greenMissing) {
        expect(hole.frontFromLineEndYd).not.toBeNull();
        expect(hole.backFromLineEndYd).not.toBeNull();
        expect(highCedarsPlan(hole.hole)?.green.length).toBeGreaterThan(2);
      }
      const lines = buildPlayLines(hole, 'white', { headwindMph: null, temperatureF: null });
      expect(lines.find((item) => item.id === 'balanced')?.carryYards).toBe(hole.yards.white);
      expect(lines.find((item) => item.id === 'balanced')?.carryLabel).toBe('Card');
      expect(lines.every((item) => item.id === 'balanced' || item.carryLabel === 'Estimated')).toBe(true);
    }
    expect(highCedarsTees.find((tee) => tee.key === 'blue')?.totalYards).toBe(6647);
    expect(highCedarsTees.find((tee) => tee.key === 'white')?.totalYards).toBe(6260);
    expect(highCedarsTees.find((tee) => tee.key === 'gold')?.totalYards).toBe(5577);
    expect(highCedarsTees.find((tee) => tee.key === 'red')?.totalYards).toBe(5295);
    expect(HIGH_CEDARS_GOLD_PRINTED_TOTAL).toBe(5579);
    expect(highCedarsTees.find((tee) => tee.key === 'blue')?.womenRating).toBeNull();
    expect(highCedarsTees.find((tee) => tee.key === 'white')?.womenRating).toEqual({ course: 75.5, slope: 127 });
    expect(highCedarsTees.find((tee) => tee.key === 'gold')?.womenRating).toEqual({ course: 71.5, slope: 118 });
    expect(highCedarsTees.find((tee) => tee.key === 'red')?.womenRating).toEqual({ course: 70.5, slope: 115 });
    expect(new Set(highCedarsCourse.holes.map((hole) => hole.strokeIndex)).size).toBe(18);
    expect(new Set(highCedarsCourse.holes.map((hole) => hole.strokeIndexRed)).size).toBe(18);
  });
});
