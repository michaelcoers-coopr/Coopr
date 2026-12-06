import { sha256 } from './hash';
import { decodeTerrainGrid, terrainProjectedToPixel, type TerrainAffine, type TerrainGrid, type TerrainGridSpec } from '../terrain-grid';

export const TERRAIN_SCHEMA = 'coopr.terrain/1' as const;
export interface TerrainAsset { file: string; sha256: string; bytes: number }
export interface TerrainDelivery {
  schema: typeof TERRAIN_SCHEMA;
  courseId: string;
  hole: number;
  status: 'internal';
  crs: 'EPSG:26910';
  verticalDatum: string;
  heightEncoding: 'uint16-centimetres-le';
  maskEncoding: 'uint8-valid';
  grid: TerrainGridSpec;
  pixelCornerAffine: TerrainAffine;
  textureSize: [number, number];
  assets: { heights: TerrainAsset; mask: TerrainAsset; texture: TerrainAsset };
  sources: { role: 'dem' | 'aerial'; id: string; sha256: string; attribution: string }[];
  sourceImageSha256: string;
  textureRecipe: string;
  attribution: string;
  limitations: string[];
}

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const nonempty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const digest = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const relativeFile = (v: unknown): v is string => nonempty(v) && /^[a-zA-Z0-9._/-]+$/.test(v) && !v.startsWith('/') && !v.split('/').some(p => p === '..' || p === '.' || !p);

/** Check the delivered RGB JPEG header against the manifest; the renderer still handles decode failures. */
function jpegDimensions(bytes: Uint8Array): [number, number] | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8
    || bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) return null;
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset++] !== 0xff) return null;
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === undefined || marker === 0xda || marker === 0xd9) return null;
    const length = (bytes[offset]! << 8) | bytes[offset + 1]!;
    if (length < 2 || offset + length > bytes.length - 2) return null;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (length !== 17 || bytes[offset + 2] !== 8 || bytes[offset + 7] !== 3) return null;
      return [(bytes[offset + 5]! << 8) | bytes[offset + 6]!, (bytes[offset + 3]! << 8) | bytes[offset + 4]!];
    }
    offset += length;
  }
  return null;
}

/** Course Factory verification against actual delivery bytes, separate from imagery/rights approval. */
export function validateTerrainDelivery(value: unknown, identity: { courseId: string; hole: number }, read: (file: string) => Uint8Array | null):
  { available: true; manifest: TerrainDelivery; grid: TerrainGrid } | { available: false; reasons: string[] } {
  const unavailable = (reason: string) => ({ available: false as const, reasons: [reason] });
  if (value == null) return unavailable('Terrain is not supplied; keep the existing play view.');
  if (!record(value) || value.schema !== TERRAIN_SCHEMA || value.courseId !== identity.courseId || value.hole !== identity.hole
    || !nonempty(value.courseId) || !Number.isInteger(value.hole) || (value.hole as number) < 1 || (value.hole as number) > 18
    || value.status !== 'internal' || value.crs !== 'EPSG:26910' || !nonempty(value.verticalDatum)
    || value.heightEncoding !== 'uint16-centimetres-le' || value.maskEncoding !== 'uint8-valid'
    || !nonempty(value.attribution) || !digest(value.sourceImageSha256) || !nonempty(value.textureRecipe)
    || !Array.isArray(value.limitations) || value.limitations.length === 0 || !value.limitations.every(nonempty)
    || !record(value.grid) || !record(value.assets)) return unavailable('Malformed terrain identity, schema, units or attribution.');
  const grid = value.grid;
  if (![grid.nx, grid.ny].every(n => typeof n === 'number' && Number.isInteger(n) && n >= 2 && n <= 160)
    || ![grid.dx, grid.dy].every(n => typeof n === 'number' && Number.isFinite(n) && n > 0)
    || typeof grid.originM !== 'number' || !Number.isFinite(grid.originM)) return unavailable('Malformed terrain grid.');
  const affine = value.pixelCornerAffine;
  const size = value.textureSize;
  if (!Array.isArray(affine) || affine.length !== 6 || !affine.every(n => typeof n === 'number' && Number.isFinite(n))
    || !Array.isArray(size) || size.length !== 2 || !size.every(n => Number.isInteger(n) && n > 0 && n <= 8192)) return unavailable('Malformed terrain affine or texture dimensions.');
  try { terrainProjectedToPixel(affine as TerrainAffine, affine[2], affine[5]); } catch { return unavailable('Singular terrain affine.'); }
  const width = Math.hypot(affine[0], affine[3]) * size[0], length = Math.hypot(affine[1], affine[4]) * size[1];
  const gridWidth = (grid.dx as number) * ((grid.nx as number) - 1), gridLength = (grid.dy as number) * ((grid.ny as number) - 1);
  // This rectangular mesh does not silently reinterpret skewed source rasters.
  const dot = affine[0] * affine[1] + affine[3] * affine[4];
  if (!Number.isFinite(width + length) || width > 10000 || length > 10000
    || Math.abs(width - gridWidth) > 0.01 || Math.abs(length - gridLength) > 0.01
    || Math.abs(dot) > 1e-6 * Math.hypot(affine[0], affine[3]) * Math.hypot(affine[1], affine[4])) return unavailable('Terrain grid does not match the rectangular texture footprint.');
  if (!Array.isArray(value.sources) || !value.sources.some(s => record(s) && s.role === 'dem') || !value.sources.some(s => record(s) && s.role === 'aerial')
    || !value.sources.every(s => record(s) && (s.role === 'dem' || s.role === 'aerial') && nonempty(s.id) && digest(s.sha256) && nonempty(s.attribution))) return unavailable('Missing terrain source provenance.');
  const bytes: Record<string, Uint8Array> = {};
  const files = new Set<string>();
  for (const key of ['heights', 'mask', 'texture']) {
    const asset = value.assets[key];
    if (!record(asset) || !relativeFile(asset.file) || !digest(asset.sha256) || !Number.isSafeInteger(asset.bytes)
      || (asset.bytes as number) < 1 || (asset.bytes as number) > 4 * 1024 * 1024 || files.has(asset.file)) return unavailable('Invalid or duplicate terrain asset reference.');
    files.add(asset.file);
    try {
      const body = read(asset.file);
      if (!body || body.byteLength !== asset.bytes || sha256(Buffer.from(body)) !== asset.sha256) return unavailable(`Terrain ${key} is missing or fails its delivery hash.`);
      bytes[key] = body;
    } catch { return unavailable(`Terrain ${key} cannot be read.`); }
  }
  try {
    const manifest = value as unknown as TerrainDelivery;
    const dimensions = jpegDimensions(bytes.texture!);
    if (!dimensions || dimensions[0] !== manifest.textureSize[0] || dimensions[1] !== manifest.textureSize[1]) return unavailable('Terrain texture JPEG dimensions do not match its manifest.');
    return { available: true, manifest, grid: decodeTerrainGrid(manifest.grid, bytes.heights!, bytes.mask!) };
  } catch { return unavailable('Terrain grid or mask bytes are malformed.'); }
}

/** Internal availability never grants commercial publication, native renderer readiness or overlays. */
export function terrainViewAllowed(available: boolean, mode: 'practice' | 'distance_only' | 'devices_prohibited', internalPreview: boolean): boolean {
  return available && internalPreview && mode === 'practice';
}
