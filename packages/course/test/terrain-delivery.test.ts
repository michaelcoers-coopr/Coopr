import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sha256 } from '../src/package/hash';
import { validateTerrainDelivery, terrainViewAllowed, type TerrainDelivery } from '../src/package/terrain';

function fixture() {
  const bodies: Record<string, Uint8Array> = {
    'heights.bin': new Uint8Array(18), 'mask.bin': new Uint8Array(9).fill(1),
    'texture.jpg': readFileSync(new URL('./fixtures/terrain-8x8.jpg', import.meta.url)),
  };
  const asset = (file: string) => ({ file, bytes: bodies[file]!.length, sha256: sha256(Buffer.from(bodies[file]!)) });
  const manifest: TerrainDelivery = {
    schema: 'coopr.terrain/1', courseId: 'auburn', hole: 1, status: 'internal', crs: 'EPSG:26910',
    verticalDatum: 'NAVD88 (source metadata)', heightEncoding: 'uint16-centimetres-le', maskEncoding: 'uint8-valid',
    grid: { nx: 3, ny: 3, dx: 4, dy: 4, originM: 50 }, pixelCornerAffine: [1, 0, 100, 0, -1, 200], textureSize: [8, 8],
    assets: { heights: asset('heights.bin'), mask: asset('mask.bin'), texture: asset('texture.jpg') },
    sources: [{ role: 'dem', id: 'dem.tif', sha256: 'a'.repeat(64), attribution: 'USGS' },
      { role: 'aerial', id: 'aerial.tif', sha256: 'b'.repeat(64), attribution: 'USDA NAIP' }],
    sourceImageSha256: 'c'.repeat(64), textureRecipe: 'RGB JPEG', attribution: 'USGS / USDA NAIP', limitations: ['Internal use only'],
  };
  return { manifest, bodies, validate: () => validateTerrainDelivery(manifest, { courseId: 'auburn', hole: 1 }, f => bodies[f] ?? null) };
}

describe('terrain delivery validation and fallback', () => {
  it('accepts exact bytes for the intended hole without granting public or competitive use', () => {
    const f = fixture(); const result = f.validate(); expect(result.available).toBe(true);
    if (result.available) expect(result.grid.heightsCm.length).toBe(9);
    expect(terrainViewAllowed(true, 'practice', true)).toBe(true);
    expect(terrainViewAllowed(true, 'practice', false)).toBe(false);
    expect(terrainViewAllowed(true, 'distance_only', true)).toBe(false);
    expect(terrainViewAllowed(true, 'devices_prohibited', true)).toBe(false);
    expect(terrainViewAllowed(false, 'practice', true)).toBe(false);
  });
  it('returns a safe unavailable result when terrain is absent', () => {
    expect(validateTerrainDelivery(undefined, { courseId: 'auburn', hole: 1 }, () => { throw Error('must not read'); }).available).toBe(false);
  });
  it.each(['heights.bin', 'mask.bin', 'texture.jpg'])('rejects altered or missing %s', file => {
    const f = fixture(); f.bodies[file] = f.bodies[file]!.slice(); f.bodies[file]![0] ^= 1;
    expect(f.validate().available).toBe(false); delete f.bodies[file]; expect(f.validate().available).toBe(false);
  });
  it('rejects wrong hole/course identity and read failures', () => {
    const f = fixture(); f.manifest.hole = 2; expect(f.validate().available).toBe(false);
    f.manifest.hole = 1; f.manifest.courseId = 'high-cedars'; expect(f.validate().available).toBe(false);
    f.manifest.courseId = 'auburn'; expect(validateTerrainDelivery(f.manifest, { courseId: 'auburn', hole: 1 }, () => { throw Error('offline'); }).available).toBe(false);
  });
  it.each(['../secret', '/tmp/secret', 'a//b', './texture.jpg'])('rejects unsafe asset path %s before reading it', file => {
    const f = fixture(); f.manifest.assets.heights.file = file;
    let reads = 0; const result = validateTerrainDelivery(f.manifest, { courseId: 'auburn', hole: 1 }, () => { reads++; return null; });
    expect(result.available).toBe(false); expect(reads).toBe(0);
  });
  it('rejects duplicate references, missing provenance, and mismatched footprints', () => {
    let f = fixture(); f.manifest.assets.texture = f.manifest.assets.mask; expect(f.validate().available).toBe(false);
    f = fixture(); f.manifest.sources = f.manifest.sources.filter(s => s.role !== 'dem'); expect(f.validate().available).toBe(false);
    f = fixture(); f.manifest.grid.dx = 2; expect(f.validate().available).toBe(false);
    f = fixture(); f.manifest.pixelCornerAffine[1] = 1; expect(f.validate().available).toBe(false);
  });
  it('rejects invalid masks even when their declared hashes match', () => {
    const f = fixture(); f.bodies['mask.bin']!.fill(2); f.manifest.assets.mask.sha256 = sha256(Buffer.from(f.bodies['mask.bin']!));
    expect(f.validate().available).toBe(false);
  });
  it('checks actual JPEG dimensions, not just a matching digest', () => {
    const f = fixture(); f.manifest.textureSize = [4, 4]; f.manifest.grid.dx = 2; f.manifest.grid.dy = 2;
    expect(f.validate().available).toBe(false);
    const g = fixture(); g.bodies['texture.jpg'] = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    g.manifest.assets.texture.bytes = 4; g.manifest.assets.texture.sha256 = sha256(Buffer.from(g.bodies['texture.jpg']));
    expect(g.validate().available).toBe(false);
  });
});
