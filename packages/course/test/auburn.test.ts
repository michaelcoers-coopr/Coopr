import { describe, expect, it } from 'vitest';
import {
  AUBURN_TEE_KEYS,
  applyScore,
  auburnCourse,
  distancesForTee,
  drawerStops,
  estimatedPlaysLike,
  hazardLine,
  lowerScore,
  moveDrawer,
  snapDrawer,
  strokeIndexFor,
  teeYardageTotal,
  windOnHole,
} from '../src/auburn';

describe('Auburn 2022 card', () => {
  it('lists only Blue, White, and Gold and matches the printed totals', () => {
    expect(auburnCourse.tees.map((tee) => tee.key)).toEqual(['blue', 'white', 'gold']);
    expect(auburnCourse.tees.map((tee) => tee.name)).toEqual(['Blue', 'White', 'Gold']);
    expect(AUBURN_TEE_KEYS).toEqual(['blue', 'white', 'gold']);
    expect(teeYardageTotal('blue')).toBe(6314);
    expect(teeYardageTotal('white')).toBe(6034);
    expect(teeYardageTotal('gold')).toBe(5119);
    expect(auburnCourse.holes.reduce((sum, hole) => sum + hole.par, 0)).toBe(71);
    expect(auburnCourse.par).toBe(71);
    expect(auburnCourse.holes).toHaveLength(18);
    const names = JSON.stringify(auburnCourse.tees).toLowerCase();
    expect(names).not.toContain('black');
    expect(names).not.toContain('red');
  });

  it('keeps the card yardages for the championship holes', () => {
    const hole1 = auburnCourse.holes[0];
    const hole15 = auburnCourse.holes[14];
    const hole18 = auburnCourse.holes[17];
    expect(hole1?.par).toBe(4);
    expect(hole1?.yards).toEqual({ blue: 380, white: 368, gold: 348 });
    expect(hole15?.par).toBe(4);
    expect(hole15?.strokeIndex).toBe(14);
    expect(hole15?.strokeIndexGold).toBe(12);
    expect(strokeIndexFor(hole15!, 'white')).toBe(14);
    expect(strokeIndexFor(hole15!, 'gold')).toBe(12);
    expect(auburnCourse.holes.filter((hole) => hole.strokeIndex !== hole.strokeIndexGold)).toHaveLength(11);
    expect(hole15?.yards).toEqual({ blue: 366, white: 342, gold: 273 });
    expect(hole18?.par).toBe(4);
    expect(hole18?.yards).toEqual({ blue: 373, white: 365, gold: 269 });
  });

  it('labels front and back as estimated and leaves the card number as center', () => {
    const hole = auburnCourse.holes[0];
    expect(hole).toBeTruthy();
    const white = distancesForTee(hole!, 'white');
    expect(white.center).toBe(368);
    expect(white.front).toBe(352);
    expect(white.back).toBe(380);
    expect(white.modeledLabel).toBe('Estimated');
    const blue = distancesForTee(hole!, 'blue');
    expect(blue.center).toBe(380);
    expect(blue.front).toBe(364);
    expect(blue.back).toBe(392);
  });

  it('does not invent a plays-like number when the sky is missing', () => {
    const hole = auburnCourse.holes[14];
    const quiet = estimatedPlaysLike({
      rawYards: hole!.yards.white,
      headwindMph: null,
      elevationFeet: hole!.elevationFt,
      temperatureF: null,
    });
    expect(quiet.yards).toBeNull();
    expect(quiet.label).toBe('Estimated');
    expect(quiet.missing).toContain('wind');
    expect(quiet.missing).toContain('temperature');
  });

  it('builds plays-like from slope and wind and marks it estimated', () => {
    const hole = auburnCourse.holes[14];
    const played = estimatedPlaysLike({
      rawYards: hole!.yards.white,
      headwindMph: 10,
      elevationFeet: hole!.elevationFt,
      temperatureF: 75,
    });
    expect(played.label).toBe('Estimated');
    expect(played.missing).toEqual([]);
    expect(played.yards).toBeCloseTo(345.1, 10);
    const hole15 = auburnCourse.holes[14]!;
    const helping = windOnHole({ windFromDeg: 180, windMph: 14, bearingDeg: hole15.bearingDeg });
    const downwind = estimatedPlaysLike({
      rawYards: hole15.yards.white,
      headwindMph: helping.headwindMph,
      elevationFeet: hole15.elevationFt,
      temperatureF: 75,
    });
    expect(helping.headwindMph).toBeLessThan(0);
    expect(downwind.yards).toBeGreaterThan(280);
    expect(downwind.yards).toBeLessThan(295);
    expect(downwind.label).toBe('Estimated');
  });

  it('reads wind against the hole, not as a raw compass number', () => {
    expect(windOnHole({ windFromDeg: 0, windMph: 10, bearingDeg: 0 }).phrase).toBe('10 mph into');
    expect(windOnHole({ windFromDeg: 180, windMph: 10, bearingDeg: 0 }).phrase).toBe('10 mph helping');
    expect(windOnHole({ windFromDeg: 270, windMph: 10, bearingDeg: 0 }).phrase).toBe('10 mph left to right');
    expect(windOnHole({ windFromDeg: 90, windMph: 8, bearingDeg: 0 }).phrase).toBe('8 mph right to left');
  });

  it('keeps hazard yardages on the estimated map, including a hazard behind a forward tee', () => {
    const hole = auburnCourse.holes[0];
    const bunker = hole?.hazards[0];
    expect(bunker).toBeTruthy();
    expect(hazardLine(bunker!, 'white')).toBe('bunker right 167–188');
    expect(hazardLine(bunker!, 'blue')).toBe('bunker right 179–200');
  });
});

describe('Auburn drawer', () => {
  it('keeps full inside the screen and peek short enough to show the hole', () => {
    for (const height of [568, 844, 932]) {
      const stops = drawerStops(height);
      expect(stops.full).toBeLessThanOrEqual(height);
      expect(stops.peek).toBeLessThanOrEqual(176);
      expect(stops.peek).toBeLessThanOrEqual(height * 0.4);
      expect(stops.half).toBeGreaterThan(stops.peek);
      expect(stops.half).toBeLessThan(stops.full);
      expect(snapDrawer(stops.peek + 10, stops)).toBe('peek');
      expect(snapDrawer(stops.full - 10, stops)).toBe('full');
    }
  });

  it('caps peek at 40% of the viewport even when the requested height is taller', () => {
    for (const height of [568, 844, 932]) {
      const stops = drawerStops(height, 999);
      expect(stops.peek).toBe(Math.floor(height * 0.4));
      expect(stops.peek / height).toBeLessThanOrEqual(0.4);
      expect(stops.full).toBeLessThanOrEqual(height);
    }
  });

  it('walks peek, half, and full without skipping or falling off the ends', () => {
    expect(moveDrawer('peek', 'expand')).toBe('half');
    expect(moveDrawer('half', 'expand')).toBe('full');
    expect(moveDrawer('full', 'expand')).toBe('full');
    expect(moveDrawer('full', 'collapse')).toBe('half');
    expect(moveDrawer('half', 'collapse')).toBe('peek');
    expect(moveDrawer('peek', 'collapse')).toBe('peek');
  });
});

describe('Auburn scoring taps', () => {
  it('records par on the first score tap and steps from there', () => {
    expect(applyScore(null, 4)).toBe(4);
    expect(applyScore(4, 4)).toBe(5);
    expect(lowerScore(4, 4)).toBe(3);
    expect(lowerScore(null, 3)).toBe(2);
  });
});
