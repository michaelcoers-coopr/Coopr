import { describe, expect, it } from 'vitest';
import { buildTerrainMesh } from '../../../packages/course/src/terrain-grid';
import { DEFAULT_CAMERA, cameraWith, gridForDelivery, terrainEligible, terrainMatrix } from '../src/terrain/model';
import type { TerrainData } from '../src/terrain/types';

const hash = 'a'.repeat(64);
const data: TerrainData = { courseId: 'c', hole: 1, grid: { nx: 2, ny: 2, dx: 3, dy: 9, originM: 100 },
  heightsCm: [0, 100, 200, 300], valid: [1, 1, 1, 1], textureSize: [8, 8], manifestSha256: hash,
  textureSha256: hash, attribution: 'Test', verticalDatum: 'Test', limitations: [] };
describe('terrain runtime validation and camera', () => {
  it('rejects cross-hole or changed-manifest data and malformed runtime arrays', () => {
    const read = (next: TerrainData) => gridForDelivery(next, 'c', 1, hash);
    expect(read(data).heightsCm).toEqual(Uint16Array.from([0, 100, 200, 300]));
    for (const patch of [{ hole: 2 }, { courseId: 'wrong' }, { manifestSha256: 'b'.repeat(64) },
      { heightsCm: [0, -1, 2, 3] }, { valid: [1, 1, 1, 2] }, { valid: [0, 0, 0, 0] },
      { heightsCm: [1, 2] }, { textureSize: [8, 0] }]) expect(() => read({ ...data, ...patch })).toThrow();
  });
  it('requires preview registration and practice in both the route and global policy', () => {
    expect(terrainEligible(true, true, 'practice', 'practice')).toBe(true);
    for (const mode of ['distance_only', 'devices_prohibited', '', 'unknown']) {
      expect(terrainEligible(true, true, mode, 'practice')).toBe(false);
      expect(terrainEligible(true, true, 'practice', mode)).toBe(false);
    }
    expect(terrainEligible(false, true, 'practice', 'practice')).toBe(false);
    expect(terrainEligible(true, false, 'practice', 'practice')).toBe(false);
  });
  it('clamps camera input and keeps every vertex inside reset framing across aspect and orbit changes', () => {
    expect(cameraWith(DEFAULT_CAMERA, { yaw: -15, tilt: 999, zoom: -1 })).toMatchObject({ yaw: 345, tilt: 90, zoom: .5 });
    const mesh = buildTerrainMesh(gridForDelivery(data, 'c', 1, hash));
    const original = Array.from(mesh.positions);
    for (const aspect of [.4, 1, 2.5]) for (const yaw of [0, 45, 90, 195, 270]) for (const relief of [1, 2] as const) {
      const camera = cameraWith(DEFAULT_CAMERA, { yaw, relief });
      const matrix = terrainMatrix(mesh.positions, camera, aspect);
      for (let i = 0; i < mesh.positions.length; i += 3) for (let row = 0; row < 3; row++) {
        const projected = matrix[row]! * mesh.positions[i]! + matrix[4 + row]! * mesh.positions[i + 1]! * relief + matrix[8 + row]! * mesh.positions[i + 2]! + matrix[12 + row]!;
        expect(Math.abs(projected)).toBeLessThanOrEqual(1);
      }
    }
    expect(Array.from(mesh.positions)).toEqual(original);
    const topDown = terrainMatrix(mesh.positions, cameraWith(DEFAULT_CAMERA, { tilt: 90 }), 1);
    expect(topDown[0]).toBeGreaterThan(0); // source columns go right
    expect(topDown[9]).toBeLessThan(0); // source rows go down
    expect(() => terrainMatrix(mesh.positions, DEFAULT_CAMERA, 0)).toThrow();
  });
});
