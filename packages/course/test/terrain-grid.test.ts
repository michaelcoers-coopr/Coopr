import { describe, expect, it } from 'vitest';
import { buildTerrainMesh, decodeTerrainGrid, terrainElevationM, terrainPixelToProjected, terrainProjectedToPixel, terrainSlopeDegrees, type TerrainAffine } from '../src/terrain-grid';

function grid(nx = 4, ny = 4, invalid: number[] = []) {
  const heights = new Uint8Array(nx * ny * 2), view = new DataView(heights.buffer), mask = new Uint8Array(nx * ny).fill(1);
  for (let i = 0; i < nx * ny; i++) view.setUint16(i * 2, invalid.includes(i) ? 0 : 100, true);
  invalid.forEach(i => mask[i] = 0);
  return decodeTerrainGrid({ nx, ny, dx: 3, dy: 3, originM: 50 }, heights, mask);
}

describe('terrain geometry without invented coverage', () => {
  it('decodes little-endian centimetres and keeps physical elevation separate from centered mesh', () => {
    const g = grid(); expect(terrainElevationM(g, 0, 0)).toBe(51);
    const mesh = buildTerrainMesh(g, 3); expect(mesh.centerElevationM).toBe(51);
    expect([...mesh.positions].filter((_, i) => i % 3 === 1)).toEqual([0, 0, 0, 0]);
    expect(mesh.indices.length).toBe(6); expect(mesh.displaySpacingM).toEqual([9, 9]);
  });
  it('does not bridge a missing interior source sample during decimation', () => {
    const g = grid(4, 4, [5]); expect(buildTerrainMesh(g, 3).indices.length).toBe(0);
    expect(terrainElevationM(g, 1, 1)).toBeNull();
  });
  it('excludes invalid placeholders from centering and slope gradients', () => {
    const g = grid(4, 4, [1]); expect(buildTerrainMesh(g).centerElevationM).toBe(51);
    expect(terrainSlopeDegrees(g, 0, 0)).toBeNull(); expect(terrainSlopeDegrees(g, 3, 3)).toBe(0);
  });
  it('computes a known planar gradient in metres, including edge differences', () => {
    const g = grid(); for (let y = 0; y < g.ny; y++) for (let x = 0; x < g.nx; x++) g.heightsCm[y * g.nx + x] = x * 300;
    expect(terrainSlopeDegrees(g, 2, 2)).toBeCloseTo(45, 8); expect(terrainSlopeDegrees(g, 0, 0)).toBeCloseTo(45, 8);
  });
  it('keeps top texture coordinates at the first row and omits empty regions', () => {
    const mesh = buildTerrainMesh(grid()); expect([...mesh.uv.slice(0, 2)]).toEqual([0, 0]);
    expect([...mesh.uv.slice(-2)]).toEqual([1, 1]);
    expect([...mesh.indices].every(i => i < mesh.positions.length / 3)).toBe(true);
  });
  it('round-trips projected affine corners and center without treating them as GPS', () => {
    const a: TerrainAffine = [-.529754374, .281709608, 559768.1783, .281709608, .529754374, 5242423.1593];
    for (const [x, y] of [[0, 0], [220, 0], [0, 696], [220, 696], [110, 348]]) {
      const result = terrainProjectedToPixel(a, ...terrainPixelToProjected(a, x!, y!));
      expect(result[0]).toBeCloseTo(x!, 6); expect(result[1]).toBeCloseTo(y!, 6);
    }
  });
  it('rejects malformed lengths, masks, spacing, indices and affine', () => {
    expect(() => decodeTerrainGrid({ nx: 4, ny: 4, dx: 3, dy: 3, originM: 0 }, new Uint8Array(31), new Uint8Array(16).fill(1))).toThrow();
    expect(() => decodeTerrainGrid({ nx: 4, ny: 4, dx: 3, dy: 3, originM: 0 }, new Uint8Array(32), new Uint8Array(16).fill(2))).toThrow();
    expect(() => decodeTerrainGrid({ nx: 4, ny: 4, dx: NaN, dy: 3, originM: 0 }, new Uint8Array(32), new Uint8Array(16).fill(1))).toThrow();
    expect(() => terrainElevationM(grid(), 4, 0)).toThrow(); expect(() => buildTerrainMesh(grid(), 0)).toThrow();
    expect(() => terrainProjectedToPixel([0, 0, 0, 0, 0, 0], 0, 0)).toThrow();
  });
});
