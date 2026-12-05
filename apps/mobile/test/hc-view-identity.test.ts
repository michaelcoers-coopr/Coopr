import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { clampHole, resolveHoleImagery } from '../src/imagery/resolve';
import { viewChoice } from '../src/imagery/views';

const root = join(import.meta.dirname, '../../..');
const before = JSON.parse(readFileSync(join(root, 'courses/regression/resolver-before-14fd6d3.json'), 'utf8')) as {
  courseId: string;
  hole: number;
  requested: 'cinematic' | 'tactical';
  kind: string;
}[];
const hashes = JSON.parse(readFileSync(join(root, 'courses/regression/asset-hashes-before.json'), 'utf8')) as {
  georefHash: string;
  assets: Record<string, { sha256: string; bytes: number }>;
};

describe('High Cedars view identity', () => {
  it('records the old cinematic mislabel and does not reproduce it', () => {
    const mislabeled = before.filter((row) => row.courseId === 'high-cedars' && row.requested === 'cinematic' && row.kind === 'cinematic');
    expect(mislabeled).toHaveLength(18);
    for (let hole = 1; hole <= 18; hole += 1) {
      const cinematic = resolveHoleImagery('high-cedars', hole, 'cinematic');
      const tactical = resolveHoleImagery('high-cedars', hole, 'tactical');
      expect(cinematic.kind).toBe('cinematic');
      expect(cinematic.available).toBe(false);
      expect(cinematic.metric).toBe(false);
      expect(cinematic.allowOverlays).toBe(false);
      expect(tactical.kind).toBe('tactical');
      expect(tactical.available).toBe(true);
      expect(tactical.metric).toBe(true);
      expect(tactical.registration).toBe('framing-only');
      expect(tactical.allowOverlays).toBe(false);
      expect(cinematic.sha256).not.toBe(tactical.sha256);
      expect(viewChoice('high-cedars', hole).showSelector).toBe(false);
      expect(viewChoice('high-cedars', hole).defaultView).toBe('tactical');
    }
  });

  it('clamps a hole to that course count', () => {
    expect(clampHole(19, 9)).toBe(9);
    expect(clampHole(0, 9)).toBe(1);
    expect(resolveHoleImagery('high-cedars', 19, 'tactical').hole).toBe(18);
  });

  it('keeps Auburn from answering a tactical request with the illustration', () => {
    const plate = resolveHoleImagery('auburn', 1, 'tactical');
    expect(plate.kind).toBe('tactical');
    expect(plate.available).toBe(false);
    expect(resolveHoleImagery('auburn', 1, 'cinematic').available).toBe(true);
  });

  it('keeps the delivered plates and the georef file identical to the baseline', () => {
    for (const [file, fact] of Object.entries(hashes.assets)) {
      const bytes = readFileSync(join(root, file));
      expect(bytes.length).toBe(fact.bytes);
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(fact.sha256);
    }
    const georef = readFileSync(join(root, 'apps/mobile/src/aerial/high-cedars-georef.ts'));
    expect(createHash('sha256').update(georef).digest('hex')).toBe(hashes.georefHash);
  });
});
