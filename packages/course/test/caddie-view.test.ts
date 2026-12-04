import { describe, expect, it } from 'vitest';
import { highCedarsCourse } from '../src/high-cedars-course';
import { buildPlayLines } from '../src/lines';
import { presentCaddie } from '../src/caddie-view';

const quiet = { headwindMph: null, temperatureF: null };

function view(holeNumber: number) {
  const hole = highCedarsCourse.holes[holeNumber - 1]!;
  const lines = buildPlayLines(hole, 'white', quiet);
  return presentCaddie(lines, { par: hole.par, lineYards: hole.lineMissing ? null : hole.lineYd, greenYards: hole.greenMissing ? null : hole.yards.white });
}

describe('caddie presentation', () => {
  it('keeps only the green on the par 3 8th and drops the short water', () => {
    const shown = view(8);
    expect(shown.plays.map((play) => play.carryYards)).toEqual([170]);
    expect(shown.plays.map((play) => play.id)).toEqual(['balanced']);
    expect(shown.notice).toBeNull();
  });

  it('refuses tee targets that are the green or a pitch on 15, 16, and 18', () => {
    for (const number of [15, 16, 18]) {
      const shown = view(number);
      expect(shown.notice).toBe('Insufficient data');
      expect(shown.plays).toEqual([]);
    }
  });

  it('says insufficient data when the hole line is missing', () => {
    const shown = presentCaddie(
      [{ id: 'balanced', target: 'Center', reason: 'Center', carryYards: 400, carryLabel: 'Card', playsLikeYards: null, hazard: null }],
      { par: 4, lineYards: null, greenYards: 400 },
    );
    expect(shown.notice).toBe('Insufficient data');
    expect(shown.plays).toEqual([]);
  });
});
