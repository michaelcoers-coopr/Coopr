import { describe, expect, it } from 'vitest';
import { holeOverlay } from '@coopr/engine';
import { loadAuburnPilot } from '@coopr/course';

const pilot = loadAuburnPilot();

describe('Auburn Golf Course', () => {
  it('uses the published scorecard and does not invent a missing yardage', () => {
    expect(pilot.record.name).toBe('Auburn Golf Course');
    expect(pilot.record.locality).toBe('Auburn');
    expect(pilot.record.region).toBe('WA');
    expect(pilot.record.provider).toBe('official-scorecard');
    expect(pilot.scorecardSource).toContain('auburngolf.org');
    expect(pilot.record.scorecard).toHaveLength(18);
    expect(pilot.record.scorecard.reduce((sum, hole) => sum + (hole.par ?? 0), 0)).toBe(71);
    expect(pilot.record.scorecard.reduce((sum, hole) => sum + (hole.yardagesByTee.blue ?? 0), 0)).toBe(6314);
    expect(pilot.record.scorecard.reduce((sum, hole) => sum + (hole.yardagesByTee.white ?? 0), 0)).toBe(6034);
    expect(pilot.record.scorecard.reduce((sum, hole) => sum + (hole.yardagesByTee.gold ?? 0), 0)).toBe(5119);
    expect(pilot.record.scorecard.map((hole) => hole.par)).toEqual([4, 4, 4, 3, 4, 4, 4, 3, 5, 5, 4, 5, 4, 3, 4, 3, 4, 4]);
    expect(pilot.record.scorecard.map((hole) => hole.strokeIndex)).toEqual([7, 5, 15, 9, 13, 1, 11, 17, 3, 2, 12, 4, 8, 18, 14, 10, 16, 6]);
    expect(pilot.womenHandicap).toHaveLength(18);
    expect(new Set(pilot.womenHandicap).size).toBe(18);
    expect(pilot.record.latitude).not.toBeNull();
    expect(pilot.record.longitude).not.toBeNull();
    expect(pilot.features.some((feature) => feature.kind === 'hole')).toBe(true);
    expect(pilot.features.every((feature) => feature.provenance.datasetClass === 'open' || feature.kind === 'course')).toBe(true);
    expect(pilot.quality).toHaveLength(18);
    expect(pilot.quality.every((hole) => hole.verification === 'unverified')).toBe(true);
    const first = holeOverlay(pilot.features, pilot.record.scorecard, 1);
    expect(first.line.length).toBeGreaterThan(1);
  });
});