import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auburnCourse, highCedarsCourse, rankedHazards } from '@coopr/course';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));

describe('play screens pass validated hazards', () => {
  it('has ranked hazard rows on Auburn and High Cedars', () => {
    const auburn = auburnCourse.holes.flatMap((hole) => rankedHazards(hole, 'white'));
    const cedars = highCedarsCourse.holes.flatMap((hole) => rankedHazards(hole, 'white'));
    expect(auburn.length).toBeGreaterThan(0);
    expect(cedars.length).toBeGreaterThan(0);
    expect(auburn.every((row) => row.kind && row.side && row.carry > 0)).toBe(true);
    expect(cedars.every((row) => row.kind && row.side && row.carry > 0)).toBe(true);
  });

  it('wires those hazard fields into both play screens', () => {
    for (const file of ['../app/auburn/play.tsx', '../app/cedars/play.tsx']) {
      const source = readFileSync(join(here, file), 'utf8');
      expect(source).toContain('rankedHazards(hole, tee)');
      expect(source).toContain('hazard?.kind');
      expect(source).toContain('hazardKind=');
      expect(source).toContain('hazardSide=');
      expect(source).toContain('hazardCarry=');
    }
  });
});
