import { describe, expect, it } from 'vitest';
import { auburnCourse } from '../src/auburn';
import { buildPlayLines, clubCall, hazardsForTee, holePlan, selectPlayLine } from '../src/lines';

const quiet = { headwindMph: null, temperatureF: null };

describe('caddie lines', () => {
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

  it('uses the mapped bunker reach and carry on the first hole, marked estimated', () => {
    const hole = auburnCourse.holes[0]!;
    const hazards = hazardsForTee(hole, 'white');
    const lines = buildPlayLines(hole, 'white', quiet);
    const conservative = lines.find((line) => line.id === 'conservative');
    const aggressive = lines.find((line) => line.id === 'aggressive');
    expect(hazards[0]?.reach).toBeGreaterThan(0);
    expect(conservative?.carryYards).toBe(Math.round(hazards[0]!.reach));
    expect(conservative?.carryLabel).toBe('Estimated');
    expect(conservative?.hazard).toContain('bunker');
    expect(aggressive?.carryYards).toBe(Math.round(hazards[0]!.carry));
    expect(aggressive?.carryLabel).toBe('Estimated');
    expect(lines.find((line) => line.id === 'balanced')?.carryYards).toBe(368);
    expect(holePlan(1)?.green.length).toBeGreaterThan(3);
    expect(holePlan(1)?.line.length).toBeGreaterThan(1);
  });
});
