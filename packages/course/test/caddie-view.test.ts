import { describe, expect, it } from 'vitest';
import { highCedarsCourse } from '../src/high-cedars-course';
import { buildPlayLines } from '../src/lines';
import { playOnLine, presentCaddie } from '../src/caddie-view';

const quiet = { headwindMph: null, temperatureF: null };

describe('caddie presentation', () => {
  it('drops a target off the mapped line', () => {
    expect(playOnLine({ lineYards: null, greenYards: 170, targetYards: 170 })).toBe(false);
    expect(playOnLine({ lineYards: 173, greenYards: 170, targetYards: 8 })).toBe(false);
    expect(playOnLine({ lineYards: 526, greenYards: 514, targetYards: 600 })).toBe(false);
    expect(playOnLine({ lineYards: 526, greenYards: 514, targetYards: 214 })).toBe(true);
  });

  it('suppresses the short targets on High Cedars 8 and 18', () => {
    for (const number of [8, 18]) {
      const hole = highCedarsCourse.holes[number - 1]!;
      const lines = buildPlayLines(hole, 'white', quiet);
      const view = presentCaddie(lines, { lineYards: hole.lineYd, greenYards: hole.yards.white });
      expect(view.plays.some((play) => play.carryYards < hole.lineYd / 8)).toBe(false);
      expect(view.plays.some((play) => play.carryYards > hole.yards.white)).toBe(false);
      if (number === 8) expect(view.plays.find((play) => play.id === 'conservative')?.carryYards ?? 0).not.toBe(8);
    }
    const eight = highCedarsCourse.holes[7]!;
    const eightView = presentCaddie(buildPlayLines(eight, 'white', quiet), { lineYards: eight.lineYd, greenYards: eight.yards.white });
    expect(eightView.plays.map((play) => play.title)).not.toContain('Conservative');
  });
});
