import { describe, expect, it } from 'vitest';
import { calculateDistance, displayDistanceYards, headwindMph, playsLike, DISTANCE_MODEL_VERSION } from '@coopr/engine';
import { estimatedPlaysLike, buildPlayLines, auburnCourse } from '@coopr/course';

const base = { rawYards: 150, headwindMph: 0, elevationFeet: 0, temperatureF: 75, context: 'shot' as const };
function result(input: Parameters<typeof calculateDistance>[0]) {
  const value = calculateDistance(input);
  if ('error' in value) throw new Error(value.error);
  return value;
}
describe('versioned distance calculation', () => {
  it.each([
    [{ headwindMph: -10 }, 142.5, 143],
    [{ headwindMph: 10 }, 165, 165],
    [{ headwindMph: headwindMph({ windMph: 10, windFromDeg: 90, shotBearingDeg: 0 }) }, 150, 150],
    [{ elevationFeet: 30 }, 160, 160],
    [{ rawYards: 250, temperatureF: 55 }, 254, 254],
    [{ rawYards: 250, temperatureF: 95 }, 246, 246],
  ])('uses the specified wind, elevation and temperature convention: %j', (change, expected, display) => {
    const value = result({ ...base, ...change });
    expect(value.modelVersion).toBe(DISTANCE_MODEL_VERSION);
    expect(value.playsLikeYards).toBeCloseTo(expected, 10);
    expect(displayDistanceYards(value.playsLikeYards)).toBe(display);
    const shot = playsLike({ ...base, ...change });
    expect('error' in shot).toBe(false);
    expect(estimatedPlaysLike({ ...base, ...change }).yards).toBe(value.playsLikeYards);
  });
  it('keeps distinct card and shot ranges and rejects invalid raw values', () => {
    expect(calculateDistance({ ...base, rawYards: 501 })).toHaveProperty('error');
    expect(result({ ...base, rawYards: 501, context: 'holeCard' }).playsLikeYards).toBe(501);
    expect(result({ ...base, rawYards: 700, context: 'holeCard' }).limitations.join(' ')).toMatch(/not current-ball/);
    for (const rawYards of [0, -1, NaN, Infinity, 701]) expect(calculateDistance({ ...base, rawYards, context: 'holeCard' })).toHaveProperty('error');
  });
  it('retains unrounded terms, rounds only for display and preserves caps', () => {
    const value = result({ ...base, rawYards: 163.27, headwindMph: -3.77, elevationFeet: 11.17, temperatureF: 63.27 });
    expect(value.wind!.yards).toBeCloseTo(-3.0776395, 10);
    expect(value.playsLikeYards).toBe(value.rawYards + value.wind!.yards + value.elevation!.yards + value.temperature!.yards);
    expect(result({ ...base, headwindMph: 200 }).wind!.yards).toBe(60);
    expect(result({ ...base, headwindMph: -200 }).wind!.yards).toBe(-60);
    expect(result({ ...base, elevationFeet: 900 }).elevation!.yards).toBe(400 / 3);
    expect(result({ ...base, rawYards: 5, elevationFeet: -400 }).playsLikeYards).toBeNull();
  });
  it.each(['headwindMph', 'elevationFeet', 'temperatureF'] as const)('never replaces missing or invalid %s with zero', key => {
    for (const absent of [null, NaN, Infinity]) {
      const value = result({ ...base, [key]: absent });
      expect(value.playsLikeYards).toBeNull();
      expect(value.missing).toHaveLength(1);
      expect(value.rawYards).toBe(150);
    }
  });
  it('rejects stale, future and unknown observation times without losing provenance', () => {
    const now = 1_000_000;
    const input = { ...base, now, target: { id: 'green-1', kind: 'green' as const }, evidence: {
      raw: { source: 'gps' as const, observedAt: now - 29_999, targetId: 'green-1' },
      wind: { source: 'weather' as const, observedAt: now - 899_999, provider: 'Weather fixture' },
      temperature: { source: 'weather' as const, observedAt: now - 899_999 },
      elevation: { source: 'terrain' as const, targetId: 'green-1' },
    } };
    expect(result(input).playsLikeYards).toBe(150);
    for (const observedAt of [now - 30_000, now - 30_001, now + 1, null, NaN]) {
      const value = result({ ...input, evidence: { ...input.evidence, raw: { ...input.evidence.raw, observedAt } } });
      expect(value.playsLikeYards).toBeNull();
      expect(value.missing).toContain('distance');
      expect(value.evidence.raw.observedAt).toBe(observedAt);
    }
    const stale = result({ ...input, now: now + 1 });
    expect(stale.missing).toEqual(['distance', 'wind', 'temperature']);
    expect(stale.evidence.wind.provider).toBe('Weather fixture');
    expect(result({ ...input, now: undefined }).playsLikeYards).toBeNull();
  });
  it('never applies another target’s elevation or raw distance', () => {
    const value = result({ ...base, target: { id: 'hazard', kind: 'hazard' }, evidence: {
      raw: { source: 'manual', targetId: 'green' }, elevation: { source: 'terrain', targetId: 'green' },
    } });
    expect(value.missing).toEqual(['distance', 'elevation']);
    expect(value.playsLikeYards).toBeNull();
    for (const target of [{ id: 'hazard', kind: 'hazard' as const }, { id: 'unknown', kind: 'unknown' as const }]) {
      const unbound = result({ ...base, elevationFeet: 30, target, evidence: { elevation: { source: 'terrain' } } });
      expect(unbound.playsLikeYards).toBeNull();
      expect(unbound.missing).toContain('elevation');
    }
    const hole = auburnCourse.holes.find(h => buildPlayLines(h, 'white', { headwindMph: 0, temperatureF: 75 }).length > 1)!;
    const lines = buildPlayLines(hole, 'white', { headwindMph: 0, temperatureF: 75 });
    expect(lines.filter(l => l.id !== 'balanced').every(l => l.playsLikeYards === null)).toBe(true);
    expect(lines.find(l => l.id === 'balanced')!.playsLikeYards).not.toBeNull();
  });
});
