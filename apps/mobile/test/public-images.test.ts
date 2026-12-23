import { describe, expect, it } from 'vitest';
import { COURSE_REGISTRY } from '../src/courses/public-registry';
import { aerialPlate } from '../src/aerial/registry-off';
import { readFileSync } from 'node:fs';
describe('public High Cedars restrictions', () => {
  it('retains the course without photos or attribution', () => {
    const course = COURSE_REGISTRY.find(c => c.id === 'high-cedars')!;
    expect(course.holes).toHaveLength(18);
    expect(course.attribution).toBe('');
    for (const hole of course.holes) expect(hole.images).toEqual({});
    expect(aerialPlate()).toBeNull();
    expect(readFileSync(new URL('../src/courses/public-images.ts', import.meta.url), 'utf8')).not.toMatch(/aerials|high-cedars/);
  });
});
