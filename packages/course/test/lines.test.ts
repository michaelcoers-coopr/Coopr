import { describe, expect, it } from 'vitest';
import { auburnCourse } from '../src/auburn';
import { besideTheLine, buildPlayLines, clubCall, hazardsForTee, holePlan, playTitle, rankedHazards, selectPlayLine } from '../src/lines';

const quiet = { headwindMph: null, temperatureF: null };

describe('caddie lines', () => {
  it('titles the three plays for the button', () => {
    expect(playTitle('conservative')).toBe('Conservative');
    expect(playTitle('balanced')).toBe('Balanced');
    expect(playTitle('aggressive')).toBe('Aggressive');
  });

  it('selects only a line that was actually built', () => {
    expect(selectPlayLine(null, 'balanced', ['balanced'])).toBe('balanced');
    expect(selectPlayLine('balanced', 'aggressive', ['balanced'])).toBe('balanced');
    expect(selectPlayLine('conservative', 'aggressive', ['conservative', 'balanced', 'aggressive'])).toBe('aggressive');
  });

  it('omits a layup and a carry when the hole has no mapped hazard', () => {
    const hole = auburnCourse.holes.find((item) => item.hazards.length === 0);
    expect(hole).toBeTruthy();
    const lines = buildPlayLines(hole!, 'white', quiet);
    expect(lines.map((line) => line.id)).toEqual(['balanced']);
    expect(lines[0]?.hazard).toBeNull();
    expect(lines[0]?.carryLabel).toBe('Card');
    expect(lines[0]?.playsLikeYards).toBeNull();
    expect(clubCall(lines[0]!.carryYards, [])).toBeNull();
  });

  it('ranks hole 1 by the fairway bunker, not the one beside the tee', () => {
    const hole = auburnCourse.holes[0]!;
    const ranked = rankedHazards(hole, 'white');
    const teeSide = hazardsForTee(hole, 'white').find((hazard) => hazard.reach === 49);
    expect(teeSide?.offLineYd).toBe(40);
    expect(besideTheLine(teeSide?.offLineYd ?? null, teeSide?.reach ?? 0)).toBe(false);
    expect(ranked[0]?.reach).toBe(167);
    expect(ranked[0]?.carry).toBe(188);
    expect(ranked.some((hazard) => hazard.reach === 49)).toBe(false);
    const lines = buildPlayLines(hole, 'white', quiet);
    expect(lines.find((line) => line.id === 'conservative')?.carryYards).toBe(167);
    expect(lines.find((line) => line.id === 'conservative')?.carryLabel).toBe('Estimated');
    expect(lines.find((line) => line.id === 'aggressive')?.carryYards).toBe(188);
    expect(lines.find((line) => line.id === 'balanced')?.carryYards).toBe(368);
    expect(lines.find((line) => line.id === 'balanced')?.carryLabel).toBe('Card');
    expect(holePlan(1)?.green.length).toBeGreaterThan(3);
  });

  it('ranks hole 15 by the left fairway bunker, not a tree or the green', () => {
    const hole = auburnCourse.holes[14]!;
    const ranked = rankedHazards(hole, 'white');
    expect(ranked[0]?.kind).toBe('bunker');
    expect(ranked[0]?.side).toBe('left');
    expect(ranked[0]?.reach).toBe(261);
    expect(ranked[0]?.offLineYd).toBe(13);
    expect(ranked.some((hazard) => hazard.kind === 'trees')).toBe(false);
    expect(ranked.some((hazard) => hazard.reach >= 342)).toBe(false);
    const lines = buildPlayLines(hole, 'white', quiet);
    expect(lines.find((line) => line.id === 'conservative')?.carryYards).toBe(261);
    expect(lines.find((line) => line.id === 'aggressive')?.hazard).toContain('left');
  });
});
