import type { ExpoWebGLRenderingContext } from 'expo-gl';
import type { TerrainMesh } from '../../../../packages/course/src/terrain-grid';
import { terrainMatrix, type TerrainCamera } from './model';

const vertexSource = `
attribute vec3 aPosition;
attribute vec2 aUv;
attribute vec2 aSlope;
uniform mat4 uMatrix;
uniform float uRelief;
varying vec2 vUv;
varying vec2 vSlope;
void main() {
  gl_Position = uMatrix * vec4(aPosition.x, aPosition.y * uRelief, aPosition.z, 1.0);
  vUv = aUv; vSlope = aSlope;
}`;
const fragmentSource = `
precision mediump float;
uniform sampler2D uTexture;
uniform float uSlope;
varying vec2 vUv;
varying vec2 vSlope;
void main() {
  vec3 aerial = texture2D(uTexture, vUv).rgb;
  vec3 color = mix(vec3(0.2,0.65,0.35), vec3(1.0,0.76,0.16), clamp(vSlope.x / 20.0,0.0,1.0));
  color = mix(color, vec3(0.86,0.23,0.15), clamp((vSlope.x-20.0)/20.0,0.0,1.0));
  if (vSlope.y < 0.999) color = vec3(0.45);
  gl_FragColor = vec4(mix(aerial, mix(aerial,color,0.75), uSlope),1.0);
}`;

/** GPU objects belong to one mounted view. No continuous rendering loop or shared context. */
export function createTerrainRenderer(gl: ExpoWebGLRenderingContext, mesh: TerrainMesh, textureSource: TexImageSource | { localUri: string; width: number; height: number }) {
  const shaders: WebGLShader[] = [], buffers: WebGLBuffer[] = [];
  let program: WebGLProgram | null = null, texture: WebGLTexture | null = null, disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const b of buffers) gl.deleteBuffer(b);
    for (const s of shaders) gl.deleteShader(s);
    if (texture) gl.deleteTexture(texture);
    if (program) gl.deleteProgram(program);
  };
  try {
    const compile = (kind: number, source: string) => {
      const s = gl.createShader(kind); if (!s) throw Error('Graphics unavailable'); shaders.push(s);
      gl.shaderSource(s, source); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error('Terrain shader could not compile');
      return s;
    };
    program = gl.createProgram(); if (!program) throw Error('Graphics unavailable');
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program); if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('Terrain shader could not link');
    gl.useProgram(program);
    const attribute = (name: string, values: Float32Array, size: number) => {
      const b = gl.createBuffer(); if (!b) throw Error('Graphics unavailable'); buffers.push(b);
      gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
      const location = gl.getAttribLocation(program!, name); if (location < 0) throw Error('Missing terrain attribute');
      gl.enableVertexAttribArray(location); gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
    };
    attribute('aPosition', mesh.positions, 3); attribute('aUv', mesh.uv, 2);
    const slopes = new Float32Array(mesh.slopeDegrees.length * 2);
    mesh.slopeDegrees.forEach((s, i) => { slopes[i * 2] = Number.isFinite(s) ? s : 0; slopes[i * 2 + 1] = Number.isFinite(s) ? 1 : 0; });
    attribute('aSlope', slopes, 2);
    const index = gl.createBuffer(); if (!index) throw Error('Graphics unavailable'); buffers.push(index);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    texture = gl.createTexture(); if (!texture) throw Error('Graphics unavailable');
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    // Expo accepts a localUri source on native; browsers receive a decoded HTML image.
    // Native Expo decodes local images to four channels (STBI_rgb_alpha).
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, textureSource as TexImageSource);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const matrix = gl.getUniformLocation(program, 'uMatrix'), relief = gl.getUniformLocation(program, 'uRelief'), slope = gl.getUniformLocation(program, 'uSlope');
    gl.uniform1i(gl.getUniformLocation(program, 'uTexture'), 0);
    if (gl.getError() !== gl.NO_ERROR) throw Error('Terrain texture could not load');
    return {
      draw(camera: TerrainCamera) {
        if (disposed) return false;
        if (gl.isContextLost()) throw Error('Terrain graphics context was lost');
        const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
        if (width < 1 || height < 1) return false;
        gl.viewport(0, 0, width, height); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
        gl.clearColor(.035, .085, .13, 1); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(program); gl.uniformMatrix4fv(matrix, false, terrainMatrix(mesh.positions, camera, width / height));
        gl.uniform1f(relief, camera.relief); gl.uniform1f(slope, camera.slope ? 1 : 0);
        gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
        gl.flush(); gl.endFrameEXP();
        if (gl.getError() !== gl.NO_ERROR) throw Error('Terrain drawing failed');
        return true;
      },
      dispose,
    };
  } catch (error) { dispose(); throw error; }
}
