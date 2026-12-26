/** Terrain geometry only. Metres and unexaggerated heights; never caddie/GPS authority. */
export interface TerrainGridSpec {
  nx: number;
  ny: number;
  dx: number;
  dy: number;
  originM: number;
}

export interface TerrainGrid extends TerrainGridSpec {
  /** Row-major elevations relative to originM, encoded as centimetres. */
  heightsCm: Uint16Array;
  valid: Uint8Array;
}

export const TERRAIN_MAX_AXIS = 160;

export function decodeTerrainGrid(spec: TerrainGridSpec, heights: Uint8Array, mask: Uint8Array): TerrainGrid {
  if (![spec.nx, spec.ny].every(n => Number.isInteger(n) && n >= 2 && n <= TERRAIN_MAX_AXIS)
    || ![spec.dx, spec.dy].every(n => Number.isFinite(n) && n > 0)
    || !Number.isFinite(spec.originM) || Math.abs(spec.originM) > 20000
    || spec.dx * (spec.nx - 1) > 10000 || spec.dy * (spec.ny - 1) > 10000) throw new Error('Invalid terrain grid dimensions or units');
  const count = spec.nx * spec.ny;
  if (heights.byteLength !== count * 2 || mask.byteLength !== count) throw new Error('Terrain byte length mismatch');
  if (mask.some(value => value !== 0 && value !== 1) || !mask.some(value => value === 1)) throw new Error('Invalid or empty terrain mask');
  const view = new DataView(heights.buffer, heights.byteOffset, heights.byteLength);
  const heightsCm = Uint16Array.from({ length: count }, (_, i) => view.getUint16(i * 2, true));
  return { ...spec, heightsCm, valid: mask.slice() };
}

function nodeIndex(grid: TerrainGrid, x: number, y: number): number {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= grid.nx || y >= grid.ny) {
    throw new Error('Terrain node outside grid');
  }
  return y * grid.nx + x;
}

export function terrainElevationM(grid: TerrainGrid, x: number, y: number): number | null {
  const i = nodeIndex(grid, x, y);
  return grid.valid[i] ? grid.originM + grid.heightsCm[i]! / 100 : null;
}

/** Coarse terrain gradient. A missing neighbor means unknown, never zero or putting slope. */
export function terrainSlopeDegrees(grid: TerrainGrid, x: number, y: number): number | null {
  const i = nodeIndex(grid, x, y);
  const left = Math.max(0, x - 1), right = Math.min(grid.nx - 1, x + 1);
  const top = Math.max(0, y - 1), bottom = Math.min(grid.ny - 1, y + 1);
  const indices = [i, nodeIndex(grid, left, y), nodeIndex(grid, right, y), nodeIndex(grid, x, top), nodeIndex(grid, x, bottom)];
  if (indices.some(index => !grid.valid[index])) return null;
  const sx = (grid.heightsCm[indices[2]!]! - grid.heightsCm[indices[1]!]!) / 100 / ((right - left) * grid.dx);
  const sy = (grid.heightsCm[indices[4]!]! - grid.heightsCm[indices[3]!]!) / 100 / ((bottom - top) * grid.dy);
  return Math.atan(Math.hypot(sx, sy)) * 180 / Math.PI;
}

export interface TerrainMesh {
  positions: Float32Array;
  uv: Float32Array;
  indices: Uint16Array;
  /** NaN means the local gradient is unavailable; do not color it as flat. */
  slopeDegrees: Float32Array;
  centerElevationM: number;
  sourceSpacingM: [number, number];
  /** Maximum spacing after decimation; boundary cells can be smaller. */
  displaySpacingM: [number, number];
}

/** Every source node in a decimated cell must be valid, including skipped interior nodes. */
export function buildTerrainMesh(grid: TerrainGrid, stride = 1): TerrainMesh {
  if (!Number.isInteger(stride) || stride < 1 || stride >= Math.min(grid.nx, grid.ny)) throw new Error('Invalid terrain stride');
  const axis = (size: number) => {
    const values: number[] = [];
    for (let i = 0; i < size - 1; i += stride) values.push(i);
    values.push(size - 1);
    return values;
  };
  const xs = axis(grid.nx), ys = axis(grid.ny);
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < grid.valid.length; i++) if (grid.valid[i]) {
    min = Math.min(min, grid.heightsCm[i]! / 100); max = Math.max(max, grid.heightsCm[i]! / 100);
  }
  if (!Number.isFinite(min)) throw new Error('No valid terrain nodes');
  const middle = (min + max) / 2;
  const positions: number[] = [], uv: number[] = [], slopes: number[] = [], indices: number[] = [];
  for (const y of ys) for (const x of xs) {
    const i = nodeIndex(grid, x, y);
    positions.push((x - (grid.nx - 1) / 2) * grid.dx, grid.valid[i] ? grid.heightsCm[i]! / 100 - middle : 0, (y - (grid.ny - 1) / 2) * grid.dy);
    uv.push(x / (grid.nx - 1), y / (grid.ny - 1));
    slopes.push(terrainSlopeDegrees(grid, x, y) ?? NaN);
  }
  for (let row = 0; row < ys.length - 1; row++) for (let col = 0; col < xs.length - 1; col++) {
    let valid = true;
    for (let y = ys[row]!; y <= ys[row + 1]! && valid; y++) for (let x = xs[col]!; x <= xs[col + 1]!; x++) {
      if (!grid.valid[nodeIndex(grid, x, y)]) { valid = false; break; }
    }
    if (!valid) continue;
    const i = row * xs.length + col, j = i + xs.length;
    indices.push(i, j, i + 1, i + 1, j, j + 1);
  }
  return { positions: Float32Array.from(positions), uv: Float32Array.from(uv), indices: Uint16Array.from(indices),
    slopeDegrees: Float32Array.from(slopes), centerElevationM: grid.originM + middle,
    sourceSpacingM: [grid.dx, grid.dy], displaySpacingM: [Math.min(stride, grid.nx - 1) * grid.dx, Math.min(stride, grid.ny - 1) * grid.dy] };
}

export type TerrainAffine = [number, number, number, number, number, number];
/** Pixel-corner affine in a projected metre CRS, not latitude/longitude. */
export function terrainPixelToProjected(affine: TerrainAffine, x: number, y: number): [number, number] {
  if (!affine.every(Number.isFinite) || ![x, y].every(Number.isFinite)) throw new Error('Invalid terrain coordinates');
  const result: [number, number] = [affine[0] * x + affine[1] * y + affine[2], affine[3] * x + affine[4] * y + affine[5]];
  if (!result.every(Number.isFinite)) throw new Error('Terrain coordinate overflow');
  return result;
}

export function terrainProjectedToPixel(affine: TerrainAffine, east: number, north: number): [number, number] {
  const [a, b, c, d, e, f] = affine, det = a * e - b * d;
  if (!affine.every(Number.isFinite) || ![east, north].every(Number.isFinite) || !Number.isFinite(det) || Math.abs(det) < 1e-12) throw new Error('Invalid terrain affine');
  const result: [number, number] = [(e * (east - c) - b * (north - f)) / det, (a * (north - f) - d * (east - c)) / det];
  if (!result.every(Number.isFinite)) throw new Error('Terrain coordinate overflow');
  return result;
}
