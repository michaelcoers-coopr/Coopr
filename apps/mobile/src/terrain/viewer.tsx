import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Asset } from 'expo-asset';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { buildTerrainMesh, type TerrainMesh } from '../../../../packages/course/src/terrain-grid';
import { DEFAULT_CAMERA, cameraWith, gridForDelivery, type TerrainCamera } from './model';
import { createTerrainRenderer } from './renderer';
import type { TerrainData, TerrainEntry } from './types';

type Loaded = { data: TerrainData; mesh: TerrainMesh; texture: HTMLImageElement | { localUri: string; width: number; height: number } };

/** A view-local lifetime: decode only the selected hole and dispose all GPU resources on close. */
export default function TerrainViewer({ entry }: { entry: TerrainEntry }) {
  const { height } = useWindowDimensions();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [camera, setCamera] = useState<TerrainCamera>(DEFAULT_CAMERA);
  const currentCamera = useRef(camera); currentCamera.current = camera;
  const renderer = useRef<ReturnType<typeof createTerrainRenderer> | null>(null);
  const alive = useRef(true), frame = useRef<number | null>(null);
  const graphicsAllowed = useRef(true);
  const fail = useCallback(() => {
    graphicsAllowed.current = false;
    if (frame.current !== null) { cancelAnimationFrame(frame.current); frame.current = null; }
    renderer.current?.dispose(); renderer.current = null;
    if (alive.current) { setFailed(true); setLoaded(null); }
  }, []);
  const draw = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    // Layout updates the drawing buffer after the layout callback; paint on the next frame.
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      if (!alive.current || !graphicsAllowed.current || !renderer.current) return;
      try { if (renderer.current.draw(currentCamera.current)) setReady(true); } catch { fail(); }
    });
  }, [fail]);
  useEffect(() => {
    alive.current = true;
    graphicsAllowed.current = true;
    let canceled = false, image: HTMLImageElement | null = null;
    const timeout = setTimeout(() => { canceled = true; fail(); }, 10000);
    void (async () => {
      const module = await entry.load();
      if (canceled) return;
      const mesh = buildTerrainMesh(gridForDelivery(module.data, entry.courseId, entry.hole, entry.manifestSha256));
      if (!mesh.indices.length) throw Error('No terrain surface');
      const asset = await Asset.fromModule(module.texture).downloadAsync();
      if (canceled) return;
      const [width, textureHeight] = module.data.textureSize as [number, number];
      let texture: Loaded['texture'];
      if (Platform.OS === 'web') {
        image = new globalThis.Image();
        const decoded = image;
        await new Promise<void>((resolve, reject) => {
          decoded.onload = () => resolve(); decoded.onerror = () => reject(Error('Terrain image could not decode'));
          decoded.src = asset.localUri || asset.uri;
        });
        if (canceled) return;
        if (decoded.naturalWidth !== width || decoded.naturalHeight !== textureHeight) throw Error('Terrain image dimensions changed');
        texture = decoded;
      } else {
        if (!asset.localUri) throw Error('Terrain image is not local');
        texture = { localUri: asset.localUri, width, height: textureHeight };
      }
      if (!canceled) { setLoaded({ data: module.data, mesh, texture }); clearTimeout(timeout); }
    })().catch(() => { if (!canceled) { clearTimeout(timeout); fail(); } });
    return () => {
      canceled = true; alive.current = false; graphicsAllowed.current = false; clearTimeout(timeout);
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      renderer.current?.dispose(); renderer.current = null;
      if (image) { image.onload = null; image.onerror = null; image.src = ''; }
    };
  }, [entry, fail]);
  useEffect(() => { draw(); }, [camera, draw]);
  useEffect(() => {
    if (!loaded || ready || failed) return;
    const timeout = setTimeout(fail, 10000);
    return () => clearTimeout(timeout);
  }, [loaded, ready, failed, fail]);
  const onContextCreate = useCallback((gl: ExpoWebGLRenderingContext) => {
    if (!alive.current || !graphicsAllowed.current || !loaded) return;
    try {
      renderer.current?.dispose();
      renderer.current = createTerrainRenderer(gl, loaded.mesh, loaded.texture);
      draw();
    } catch { fail(); }
  }, [loaded, draw, fail]);
  const change = (patch: Partial<TerrainCamera>) => setCamera(old => cameraWith(old, patch));
  if (failed) return <Text accessibilityRole="alert" style={styles.message}>Terrain is unavailable. Close this preview to return to your hole. Your round is unchanged.</Text>;
  return <ScrollView contentContainerStyle={styles.content}>
    <View style={[styles.viewport, { height: Math.max(200, Math.min(420, height * .42)) }]} accessibilityLabel="Three-dimensional terrain preview">
      {loaded && <GLView style={StyleSheet.absoluteFill} msaaSamples={0} onContextCreate={onContextCreate} onLayout={draw}
        {...(Platform.OS === 'web' ? { onContextLost: fail } : {})} />}
      {!ready && <Text style={styles.message} accessibilityRole="status">Loading terrain…</Text>}
    </View>
    <Text style={styles.text}>Terrain overview · not a putting read or live position</Text>
    <View style={styles.controls}>
      <Control label="Rotate left" disabled={!ready} onPress={() => change({ yaw: camera.yaw - 15 })} />
      <Control label="Rotate right" disabled={!ready} onPress={() => change({ yaw: camera.yaw + 15 })} />
      <Control label="Tilt down" disabled={!ready} onPress={() => change({ tilt: camera.tilt - 10 })} />
      <Control label="Tilt up" disabled={!ready} onPress={() => change({ tilt: camera.tilt + 10 })} />
      <Control label="Zoom out" disabled={!ready} onPress={() => change({ zoom: camera.zoom / 1.2 })} />
      <Control label="Zoom in" disabled={!ready} onPress={() => change({ zoom: camera.zoom * 1.2 })} />
      <Control label={`Relief ${camera.relief}×`} selected={camera.relief === 2} disabled={!ready} onPress={() => change({ relief: camera.relief === 1 ? 2 : 1 })} />
      <Control label="Slope colors" selected={camera.slope} disabled={!ready} onPress={() => change({ slope: !camera.slope })} />
      <Control label="Reset view" disabled={!ready} onPress={() => setCamera(DEFAULT_CAMERA)} />
    </View>
    <Text style={styles.text}>{camera.relief === 2 ? 'Relief exaggerated 2×. ' : 'True-scale relief. '}{camera.slope ? 'Coarse terrain slope: green 0°, yellow 20°, red 40° or steeper; gray unknown. Colors always use true-scale elevations.' : 'Aerial imagery over elevation data.'}</Text>
    {loaded && <><Text style={styles.detail}>{loaded.data.attribution}</Text><Text style={styles.detail}>Elevation datum: {loaded.data.verticalDatum}</Text>{loaded.data.limitations.map((line, i) => <Text key={i} style={styles.detail}>{line}</Text>)}</>}
  </ScrollView>;
}
function Control({ label, onPress, disabled, selected }: { label: string; onPress: () => void; disabled: boolean; selected?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
    style={[styles.control, selected && styles.selected, disabled && { opacity: .5 }]}><Text style={styles.text}>{label}</Text></Pressable>;
}
const styles = StyleSheet.create({
  content: { padding: 12, gap: 12 }, viewport: { backgroundColor: '#091621', borderRadius: 16, overflow: 'hidden' },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, control: { minWidth: 96, minHeight: 56, borderWidth: 1, borderColor: '#9FB3BF', borderRadius: 12, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: '#345544', borderColor: '#D3F57A' }, text: { color: '#FFF', fontSize: 16, lineHeight: 22 },
  detail: { color: '#C6D2DB', fontSize: 14, lineHeight: 20 }, message: { padding: 24, color: '#FFF', fontSize: 16, lineHeight: 22 },
});
