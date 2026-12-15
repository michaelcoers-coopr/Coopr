import { expect, it, vi } from 'vitest';
import type { ExpoWebGLRenderingContext } from 'expo-gl';
import { createTerrainRenderer } from '../src/terrain/renderer';
import { DEFAULT_CAMERA } from '../src/terrain/model';
import type { TerrainMesh } from '../../../packages/course/src/terrain-grid';

const mesh: TerrainMesh = { positions: Float32Array.from([-1, 0, -1, 1, 0, -1, -1, 1, 1]), uv: Float32Array.from([0, 0, 1, 0, 0, 1]),
  indices: Uint16Array.from([0, 1, 2]), slopeDegrees: Float32Array.from([NaN, 20, 30]), centerElevationM: 10, sourceSpacingM: [1, 1], displaySpacingM: [1, 1] };
function fakeGL(failure?: 'compile' | 'texture') {
  const calls: Record<string, ReturnType<typeof vi.fn>> = {};
  let error = false;
  const gl = new Proxy({ drawingBufferWidth: 320, drawingBufferHeight: 400, NO_ERROR: 0 }, { get: (target, name: string) => {
    if (name in target) return target[name as keyof typeof target];
    if (name === name.toUpperCase()) return name;
    return calls[name] ??= vi.fn((..._args: unknown[]) => {
      if (name.startsWith('create')) return {};
      if (name === 'getShaderParameter') return failure !== 'compile';
      if (name === 'getProgramParameter') return true;
      if (name === 'getAttribLocation') return 0;
      if (name === 'getUniformLocation') return {};
      if (name === 'texImage2D' && failure === 'texture') error = true;
      if (name === 'getError') return error ? 1 : 0;
      if (name === 'isContextLost') return false;
    });
  } }) as unknown as ExpoWebGLRenderingContext;
  return { gl, calls };
}
it('releases every allocated GPU object once on close and refuses draws after disposal', () => {
  const { gl, calls } = fakeGL();
  const renderer = createTerrainRenderer(gl, mesh, { localUri: 'local.jpg', width: 8, height: 8 });
  expect(renderer.draw(DEFAULT_CAMERA)).toBe(true);
  expect(calls.drawElements).toHaveBeenCalledTimes(1);
  expect(calls.texImage2D!.mock.calls[0]!.slice(0, 5)).toEqual(['TEXTURE_2D', 0, 'RGBA', 'RGBA', 'UNSIGNED_BYTE']);
  const slopeUpload = calls.bufferData!.mock.calls[2]![1] as Float32Array;
  expect(Array.from(slopeUpload)).toEqual([0, 0, 20, 1, 30, 1]); // unknown never uploads NaN to GPU
  renderer.dispose(); renderer.dispose();
  expect(calls.deleteBuffer).toHaveBeenCalledTimes(4);
  expect(calls.deleteShader).toHaveBeenCalledTimes(2);
  expect(calls.deleteTexture).toHaveBeenCalledTimes(1);
  expect(calls.deleteProgram).toHaveBeenCalledTimes(1);
  expect(renderer.draw(DEFAULT_CAMERA)).toBe(false);
  expect(calls.drawElements).toHaveBeenCalledTimes(1);
});
it('cleans up partial allocations when a shader or texture fails', () => {
  for (const failure of ['compile', 'texture'] as const) {
    const { gl, calls } = fakeGL(failure);
    expect(() => createTerrainRenderer(gl, mesh, { localUri: 'broken.jpg', width: 8, height: 8 })).toThrow();
    expect(calls.deleteProgram).toHaveBeenCalledTimes(1);
    expect(calls.deleteShader!.mock.calls.length).toBe(calls.createShader!.mock.calls.length);
    if (failure === 'texture') {
      expect(calls.deleteTexture).toHaveBeenCalledTimes(1);
      expect(calls.deleteBuffer!.mock.calls.length).toBe(calls.createBuffer!.mock.calls.length);
    }
  }
});
it('does not report a zero-size surface ready and rejects a lost context', () => {
  const { gl, calls } = fakeGL();
  const renderer = createTerrainRenderer(gl, mesh, { localUri: 'local.jpg', width: 8, height: 8 });
  Object.assign(gl, { drawingBufferWidth: 0 });
  expect(renderer.draw(DEFAULT_CAMERA)).toBe(false);
  calls.isContextLost!.mockReturnValue(true);
  expect(() => renderer.draw(DEFAULT_CAMERA)).toThrow('context was lost');
  renderer.dispose();
});
