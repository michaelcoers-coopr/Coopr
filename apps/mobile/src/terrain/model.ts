import { decodeTerrainGrid, type TerrainGrid } from '../../../../packages/course/src/terrain-grid';
import type { TerrainData } from './types';

export interface TerrainCamera { yaw: number; tilt: number; zoom: number; relief: 1 | 2; slope: boolean }
export const DEFAULT_CAMERA: TerrainCamera = { yaw: 0, tilt: 55, zoom: 1, relief: 1, slope: false };
export function cameraWith(camera: TerrainCamera, patch: Partial<TerrainCamera>): TerrainCamera {
  const next = { ...camera, ...patch };
  return { yaw: Number.isFinite(next.yaw) ? ((next.yaw % 360) + 360) % 360 : 0,
    tilt: Math.min(90, Math.max(15, Number.isFinite(next.tilt) ? next.tilt : 55)),
    zoom: Math.min(3, Math.max(.5, Number.isFinite(next.zoom) ? next.zoom : 1)),
    relief: next.relief === 2 ? 2 : 1, slope: next.slope === true };
}
export function terrainEligible(founder: boolean, registered: boolean, mode: string, activeMode: string): boolean {
  return founder && registered && mode === 'practice' && activeMode === 'practice';
}
/** Bundled modules are generated only after actual-file validation; recheck shape and requested identity at load. */
export function gridForDelivery(data: TerrainData, courseId: string, hole: number, manifestHash: string): TerrainGrid {
  if (data.courseId !== courseId || data.hole !== hole || data.manifestSha256 !== manifestHash
    || !/^[a-f0-9]{64}$/.test(manifestHash) || !/^[a-f0-9]{64}$/.test(data.textureSha256)
    || data.heightsCm.length > 160 * 160 || data.valid.length !== data.heightsCm.length
    || !data.heightsCm.every(n => Number.isInteger(n) && n >= 0 && n <= 65535)
    || !data.valid.every(n => n === 0 || n === 1)
    || data.textureSize.length !== 2 || !data.textureSize.every(n => Number.isInteger(n) && n > 0 && n <= 8192)) throw Error('Invalid terrain preview delivery');
  const bytes = new Uint8Array(data.heightsCm.length * 2), view = new DataView(bytes.buffer);
  data.heightsCm.forEach((n, i) => view.setUint16(i * 2, n, true));
  return decodeTerrainGrid(data.grid, bytes, Uint8Array.from(data.valid));
}

/** Column-major orthographic view/projection, with screen-up following negative texture row at yaw0. */
export function terrainMatrix(positions: Float32Array, camera: TerrainCamera, aspect: number): Float32Array {
  if (!Number.isFinite(aspect) || aspect <= 0 || positions.length < 3 || positions.length % 3) throw Error('Invalid terrain viewport');
  const yaw = camera.yaw * Math.PI / 180, tilt = camera.tilt * Math.PI / 180;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
  const view = [cy, -sy * st, sy * ct, 0, 0, ct, st, 0, -sy, -cy * st, cy * ct, 0, 0, 0, 0, 1];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, extent = 1;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i]!, y = positions[i + 1]! * camera.relief, z = positions[i + 2]!;
    if (![x, y, z].every(Number.isFinite)) throw Error('Invalid mesh position');
    const vx = cy * x - sy * z, vy = -sy * st * x + ct * y - cy * st * z;
    x0 = Math.min(x0, vx); x1 = Math.max(x1, vx); y0 = Math.min(y0, vy); y1 = Math.max(y1, vy);
    extent = Math.max(extent, Math.hypot(x, y, z));
  }
  const hh = Math.max((y1 - y0) / 2, (x1 - x0) / 2 / aspect, 1) * 1.08 / camera.zoom, hw = hh * aspect;
  const projection = [1 / hw, 0, 0, 0, 0, 1 / hh, 0, 0, 0, 0, -1 / (extent * 2), 0, -(x0 + x1) / 2 / hw, -(y0 + y1) / 2 / hh, 0, 1];
  const result = new Float32Array(16);
  for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) {
    for (let k = 0; k < 4; k++) result[col * 4 + row]! += projection[k * 4 + row]! * view[col * 4 + k]!;
  }
  return result;
}
