import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { destinationPoint, shotBearing } from '@coopr/engine';
import { NativeHoleFlyover } from '../src/hole-flyover-native';
import { holeLine, playHoleGps, OFF_HOLE_GPS_COPY } from '../src/events/green';
import { AUBURN_KEY, HIGH_CEDARS_KEY } from '../src/events/types';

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

function miss(courseKey: string, hole: number, side: number, yards: number) {
  const line = holeLine(courseKey, hole);
  const green = line[line.length - 1]!;
  const bearing = shotBearing(line) ?? 0;
  return destinationPoint(green, bearing + side, yards);
}

const NAMED = [
  { key: AUBURN_KEY, course: 'auburn' as const, hole: 12, side: -105, yards: 35, label: 'Auburn 12 by the 13th tee' },
  { key: AUBURN_KEY, course: 'auburn' as const, hole: 8, side: 90, yards: 50, label: 'Auburn 8 by the 9th tee' },
  { key: AUBURN_KEY, course: 'auburn' as const, hole: 4, side: 120, yards: 55, label: 'Auburn 4 by the 5th tee' },
  { key: AUBURN_KEY, course: 'auburn' as const, hole: 3, side: -135, yards: 60, label: 'Auburn 3 by the 4th tee' },
  { key: AUBURN_KEY, course: 'auburn' as const, hole: 13, side: -15, yards: 60, label: 'Auburn 13 by the 14th tee' },
  { key: HIGH_CEDARS_KEY, course: 'high-cedars' as const, hole: 12, side: -90, yards: 40, label: 'High Cedars by the 13th tee' },
  { key: HIGH_CEDARS_KEY, course: 'high-cedars' as const, hole: 15, side: -135, yards: 50, label: 'High Cedars by the 16th tee' },
];

let tree: ReactTestRenderer;
const labels = () => tree.root.findAllByType('Text').map((node) => String(node.props.children)).join(' | ');

describe('near-green GPS', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    vi.unstubAllGlobals();
  });

  it('keeps live GPS on named misses beside the next tee when the fix is close to this green', () => {
    for (const spot of NAMED) {
      const here = miss(spot.key, spot.hole, spot.side, spot.yards);
      const decision = playHoleGps(spot.key, spot.hole, here);
      expect(decision.green, spot.label).toBeTruthy();
      expect(decision.offHole, spot.label).toBe(false);
    }
  });

  it('keeps GPS on every hole tee, fairway midpoint, and green', () => {
    for (const key of [AUBURN_KEY, HIGH_CEDARS_KEY]) {
      for (let hole = 1; hole <= 18; hole += 1) {
        const line = holeLine(key, hole);
        for (const here of [line[0]!, line[Math.floor(line.length / 2)]!, line[line.length - 1]!]) {
          expect(playHoleGps(key, hole, here).green, `${key} hole ${hole}`).toBeTruthy();
        }
      }
    }
  });

  it('still marks a far neighbor tee as off this hole', () => {
    const far = holeLine(AUBURN_KEY, 10)[0]!;
    expect(playHoleGps(AUBURN_KEY, 1, far)).toEqual({ green: null, offHole: true });
    const cedarsFar = holeLine(HIGH_CEDARS_KEY, 10)[0]!;
    expect(playHoleGps(HIGH_CEDARS_KEY, 1, cedarsFar).offHole).toBe(true);
  });

  it('does not flicker between GPS and card on a slow walk from the green to the next tee', () => {
    const line = holeLine(AUBURN_KEY, 12);
    const green = line[line.length - 1]!;
    const nextTee = holeLine(AUBURN_KEY, 13)[0]!;
    const bearing = shotBearing([green, nextTee]) ?? 0;
    const total = Math.max(1, Math.round(Math.hypot(nextTee.lat - green.lat, nextTee.lon - green.lon) * 121600));
    let previous = playHoleGps(AUBURN_KEY, 12, green);
    let flips = 0;
    for (let step = 0; step <= 12; step += 1) {
      const along = destinationPoint(green, bearing, (step / 12) * 40);
      for (const jitter of [0, 5, -5]) {
        const here = destinationPoint(along, bearing + 90, jitter);
        const decision = playHoleGps(AUBURN_KEY, 12, here);
        if (!!decision.green !== !!previous.green) flips += 1;
        previous = decision;
      }
    }
    expect(flips).toBe(0);
    expect(total).toBeGreaterThan(0);
  });

  it('shows the same near-green GPS decision on the native map', () => {
    const here = miss(AUBURN_KEY, 8, 90, 50);
    act(() => {
      tree = create(createElement(NativeHoleFlyover, { course: 'auburn', hole: 8, tee: 'white', player: here }), {
        createNodeMock: ({ type }) => type === 'MapView'
          ? { setCamera() {}, animateCamera() {}, getCamera: async () => ({}) }
          : null,
      });
    });
    act(() => { tree.root.findByType('MapView').props.onMapReady?.(); });
    expect(labels()).toContain('From GPS');
    expect(labels()).not.toContain(OFF_HOLE_GPS_COPY);
  });
});
