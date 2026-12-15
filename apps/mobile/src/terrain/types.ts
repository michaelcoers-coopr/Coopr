import type { TerrainGridSpec } from '../../../../packages/course/src/terrain-grid';

export interface TerrainData {
  courseId: string;
  hole: number;
  grid: TerrainGridSpec;
  heightsCm: readonly number[];
  valid: readonly number[];
  textureSize: readonly number[];
  manifestSha256: string;
  textureSha256: string;
  attribution: string;
  verticalDatum: string;
  limitations: readonly string[];
}
export interface TerrainEntry {
  courseId: string;
  hole: number;
  manifestSha256: string;
  load: () => Promise<{ data: TerrainData; texture: number }>;
}
