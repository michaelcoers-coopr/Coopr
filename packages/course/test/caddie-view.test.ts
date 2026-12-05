import { describe, expect, it } from 'vitest';
import { highCedarsCourse, type HighCedarsTee } from '../src/high-cedars-course';
import { buildPlayLines } from '../src/lines';
import { caddieSummary, playOnLine, presentCaddie } from '../src/caddie-view';

const quiet = { headwindMph: null, temperatureF: null };
const tees: HighCedarsTee[] = ['blue', 'white', 'gold', 'red'];

function view(holeNumber: number, tee: HighCedarsTee = 'white') {
  const hole = highCedarsCourse.holes[holeNumber - 1]!;
  const lines = buildPlayLines(hole, tee, quiet);
  return presentCaddie(lines, { par: hole.par, lineYards: hole.lineMissing ? null : hole.lineYd, greenYards: hole.greenMissing ? null : hole.yards[tee] });
}

describe('caddie presentation', () => {
  it('keeps the card green on the par 3 8th and drops the short water', () => {
    const shown = view(8);
    expect(shown.plays.map((play) => play.id)).toEqual(['balanced']);
    expect(shown.plays.map((play) => play.carryYards)).toEqual([170]);
    expect(shown.notice).toBeNull();
  });

  it('keeps the card distance when the tee shots fail, including 18 at every tee', () => {
    expect(view(15).plays.map((play) => play.carryYards)).toEqual([306]);
    expect(view(16).plays.map((play) => play.carryYards)).toEqual([405]);
    expect(view(18, 'white').plays.map((play) => play.carryYards)).toEqual([514]);
    expect(view(18, 'gold').plays.map((play) => play.carryYards)).toEqual([433]);
    expect(view(18, 'red').plays.map((play) => play.carryYards)).toEqual([423]);
    for (const number of [15, 16, 18]) {
      const notice = view(number).notice ?? '';
      expect(notice.startsWith('No tee strategy.')).toBe(true);
      expect(notice.length).toBeLessThan(64);
      expect(caddieSummary(view(number))).toBe(notice);
    }
  });

  it('keeps a card line when the hole line is missing and there is no tee shot to reject', () => {
    const shown = presentCaddie(
      [{ id: 'balanced', target: 'Center', reason: 'Center', carryYards: 400, carryLabel: 'Card', playsLikeYards: null, hazard: null }],
      { par: 4, lineYards: null, greenYards: 400 },
    );
    expect(shown.plays.map((play) => play.carryYards)).toEqual([400]);
    expect(shown.notice).toBeNull();
    expect(caddieSummary(shown)).toBe('Set your distance for club advice.');
  });

  it('shows the card on every High Cedars tee and withholds only tee shots that fail', () => {
    let notices = 0;
    for (const hole of highCedarsCourse.holes) {
      for (const tee of tees) {
        const shown = view(hole.hole, tee);
        const card = shown.plays.find((play) => play.id === 'balanced');
        expect(card?.carryYards, `hole ${hole.hole} ${tee}`).toBe(hole.yards[tee]);
        expect(card?.carryLabel).toBe('Card');
        const line = caddieSummary(shown);
        expect(line).not.toContain('Card distance to the green');
        expect(line.length).toBeLessThan(64);
        if (shown.notice) notices += 1;
        else if (!shown.plays.some((play) => play.id !== 'balanced')) expect(line).toBe('Set your distance for club advice.');
        for (const play of shown.plays) {
          if (play.id === 'balanced') continue;
          expect(playOnLine({
            par: hole.par,
            role: 'tee',
            lineYards: hole.lineMissing ? null : hole.lineYd,
            greenYards: hole.yards[tee],
            targetYards: play.carryYards,
          })).toBe(true);
        }
      }
    }
    expect(notices).toBeLessThan(20);
  });
});
