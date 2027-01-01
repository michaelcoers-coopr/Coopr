import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { destinationPoint } from '@coopr/engine';
import { NativeHoleFlyover } from '../src/hole-flyover-native';
import { playHoleGeometry } from '../src/hole-geometry';
import { glanceGreenYards, holeLine, playHoleGps, OFF_HOLE_GPS_COPY } from '../src/events/green';
import { AUBURN_KEY, HIGH_CEDARS_KEY } from '../src/events/types';

const here = dirname(fileURLToPath(import.meta.url));
const platform = vi.hoisted(() => ({ OS: 'ios' }));
vi.mock('react-native', () => ({
  Platform: platform, StyleSheet: { create: (s: unknown) => s },
  TextInput: 'TextInput', View: 'View', Text: 'Text', Pressable: 'Pressable',
}));
vi.mock('react-native-maps', () => ({
  default: 'MapView', Marker: 'Marker', Polygon: 'Polygon', Polyline: 'Polyline',
}));
vi.mock('../src/ui', () => ({ Muted: 'Muted' }));
vi.mock('../src/hole-map-canvas', () => ({ HoleMap: 'Canvas' }));
vi.mock('../src/hole/course-drawing', () => ({ CourseDrawing: 'Drawing' }));
vi.mock('../src/golf', () => ({
  useNumbers: () => ({ active: [{ label: 'Driver', metric: 'total', yards: 221 }] }),
}));

let tree: ReactTestRenderer;
const labels = () => tree.root.findAllByType('Text').map((node) => String(node.props.children)).join(' | ');
const screen = (course: 'auburn' | 'high-cedars', hole: number, tee: string, player: { lat: number; lon: number } | null) =>
  createElement(NativeHoleFlyover, { course, hole, tee, player });

function mount(course: 'auburn' | 'high-cedars', hole: number, tee: string, player: { lat: number; lon: number } | null) {
  act(() => {
    tree = create(screen(course, hole, tee, player), {
      createNodeMock: ({ type }) => type === 'MapView'
        ? { setCamera() {}, animateCamera() {}, getCamera: async () => ({}) }
        : null,
    });
  });
  act(() => { tree.root.findByType('MapView').props.onMapReady?.(); });
}

describe('play GPS gaps', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    vi.unstubAllGlobals();
  });

  it('explains a good GPS fix that is more than 120 yards off this hole, then clears when a valid fix returns', () => {
    const hole1 = playHoleGeometry('auburn', 1, 'white')!;
    const offLine = destinationPoint(hole1.line[0]!, hole1.bearing + 90, 200);
    const onHole = destinationPoint(hole1.line[0]!, hole1.bearing, 40);
    expect(playHoleGps(AUBURN_KEY, 1, null)).toEqual({ green: null, offHole: false });
    expect(playHoleGps(AUBURN_KEY, 1, offLine)).toEqual({ green: null, offHole: true });
    expect(glanceGreenYards(AUBURN_KEY, 1, offLine)).toBeNull();

    mount('auburn', 1, 'white', null);
    expect(labels()).toContain('From estimated tee');
    expect(labels()).not.toContain(OFF_HOLE_GPS_COPY);

    act(() => tree.update(screen('auburn', 1, 'white', offLine)));
    expect(labels()).toContain(OFF_HOLE_GPS_COPY);
    expect(labels()).not.toContain('From estimated tee');
    expect(labels()).not.toContain('From GPS');

    act(() => tree.update(screen('auburn', 1, 'blue', offLine)));
    expect(labels()).toContain(OFF_HOLE_GPS_COPY);
    expect(labels()).not.toContain('Tee unmapped');

    act(() => tree.update(screen('auburn', 1, 'white', onHole)));
    expect(labels()).toContain('From GPS');
    expect(labels()).not.toContain(OFF_HOLE_GPS_COPY);

    for (const file of ['auburn/play.tsx', 'cedars/play.tsx']) {
      const source = readFileSync(join(here, '../app', file), 'utf8');
      expect(source).toContain('playHoleGps');
      expect(source).toContain('gpsOffHole');
    }
    const shell = readFileSync(join(here, '../src/hole/shell.tsx'), 'utf8');
    expect(shell).toContain('OFF_HOLE_GPS_COPY');
    expect(OFF_HOLE_GPS_COPY).toBe('GPS off this hole. Card yardage.');
  });

  it('does not treat a fix inside another hole tee or green as this hole GPS', () => {
    const hole2Tee = playHoleGeometry('auburn', 2)!.line[0]!;
    expect(glanceGreenYards(AUBURN_KEY, 1, hole2Tee)).toBeTruthy();
    // Hole 2 tee is about 54 yards from the hole 1 green, so the short shot keeps GPS.
    expect(playHoleGps(AUBURN_KEY, 1, hole2Tee).green).toBeTruthy();

    const farTee = holeLine(AUBURN_KEY, 10)[0]!;
    expect(playHoleGps(AUBURN_KEY, 1, farTee)).toEqual({ green: null, offHole: true });
    mount('auburn', 1, 'white', farTee);
    expect(labels()).toContain(OFF_HOLE_GPS_COPY);
    expect(labels()).not.toContain('From GPS');

    const hole1 = playHoleGeometry('auburn', 1, 'white')!;
    const neighborMiss = destinationPoint(hole1.line[Math.floor(hole1.line.length / 2)]!, hole1.bearing + 90, 40);
    expect(playHoleGps(AUBURN_KEY, 1, neighborMiss).green).toBeTruthy();
    act(() => tree.update(screen('auburn', 1, 'white', neighborMiss)));
    expect(labels()).toContain('From GPS');
    expect(labels()).not.toContain(OFF_HOLE_GPS_COPY);
  });

  it('uses one GPS decision for the map and the green readout on High Cedars 13', () => {
    const mapped = holeLine(HIGH_CEDARS_KEY, 13);
    const start = mapped[0]!;
    const geometry = playHoleGeometry('high-cedars', 13, 'white')!;
    const behind = destinationPoint(start, geometry.bearing + 180, 119);
    const decision = playHoleGps(HIGH_CEDARS_KEY, 13, behind);
    expect(decision.green).toBeTruthy();
    expect(decision.offHole).toBe(false);

    mount('high-cedars', 13, 'white', behind);
    expect(labels()).toContain('From GPS');
    expect(labels()).not.toContain('From estimated tee');
    expect(labels()).not.toContain(OFF_HOLE_GPS_COPY);

    for (const file of ['auburn/play.tsx', 'cedars/play.tsx']) {
      const source = readFileSync(join(here, '../app', file), 'utf8');
      expect(source).toContain('playHoleGps(');
      expect(source).not.toContain('glanceGreenYards(');
    }
  });
});
