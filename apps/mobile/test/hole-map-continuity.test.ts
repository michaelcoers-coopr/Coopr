import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement, Fragment } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { auburnCourse, highCedarsCourse, modeledTeeRoute, shotMap, yardsBetween, type CourseKey } from '@coopr/course';
import type { LatLon } from '@coopr/domain';
import { destinationPoint, distanceYards, shotBearing, PRACTICE_POLICY } from '@coopr/engine';
import { NativeHoleFlyover } from '../src/hole-flyover-native';
import { playHoleGeometry } from '../src/hole-geometry';
import { FLAT_PITCH, PLAY_PITCH, TEE_PITCH, distanceToLineYards, playCamera } from '../src/hole-flyover-geo';
import { glanceGreenYards } from '../src/events/green';
import { AUBURN_KEY } from '../src/events/types';

const here = dirname(fileURLToPath(import.meta.url));

import { HoleMap } from '../src/hole-map';
import { useHoleDecision } from '../src/caddie-decision-view';
import { subscribeGps, GPS_DISPLAY_POLICY } from '../src/gps-fix';

const watch = vi.hoisted(() => vi.fn());
vi.mock('expo-location', () => ({
  Accuracy: { BestForNavigation: 6 }, requestForegroundPermissionsAsync: async () => ({ status: 'granted' }),
  watchPositionAsync: watch,
}));
vi.mock('../src/local-store', () => ({ useLocalStore: () => ({ profiles: [], clubs: [], wedges: {} }) }));
vi.mock('../src/listen-to-pick', () => ({ ListenToPick: 'Listen' }));
vi.mock('../src/practice-carry', () => ({ PracticeCarry: 'Practice' }));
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

describe('tee planning on the existing mapped route', () => {
  for (const course of ['auburn', 'high-cedars'] as const) {
    it(course + ' uses the planner start only inside the mapped line for every tee and hole', () => {
      const data = course === 'auburn' ? auburnCourse : highCedarsCourse;
      for (const { hole } of data.holes) {
        const base = playHoleGeometry(course, hole)!;
        expect(base).toBeTruthy();
        for (const { key } of data.tees) {
          const plan = shotMap(course, hole, key)!;
          const route = modeledTeeRoute(course, hole, key);
          if (!route) {
            // A negative planner shift extrapolates behind the first segment in the 2D sketch.
            expect(plan.card).toBeGreaterThan(base.holeYards - 1);
            continue;
          }
          expect(route.card).toBe(plan.card);
          expect(route.line.at(-1)).toEqual(base.line.at(-1));
          expect(distanceToLineYards(route.line[0]!, base.line)).toBeLessThan(0.1);
          const straight = distanceYards(route.line[0]!, route.line.at(-1)!);
          expect(Math.abs(straight - yardsBetween(plan.start, plan.center))).toBeLessThan(1);
        }
      }
      expect(modeledTeeRoute(course, 1, 'unknown')).toBeNull();
    });
  }
});

// A host map accepts its initial camera once, like react-native-maps. Observe actual
// mount identity, refs and timers instead of checking for strings in the source.
function makeMap() {
  const snapshot = Promise.withResolvers<{ pitch: number }>();
  const commands: string[] = [];
  return {
    commands, snapshot,
    getCamera: vi.fn(() => snapshot.promise),
    setCamera: vi.fn((_camera: { pitch: number }) => { commands.push('set'); }),
    animateCamera: vi.fn((_camera: { pitch: number }, opts?: { duration?: number }) => {
      // react-native-maps 1.29.11 forwards 500 for zero. Apple requests animation
      // without specifying a duration. Android uses the forwarded milliseconds.
      const ms = opts?.duration ? opts.duration : 500;
      commands.push(platform.OS === 'ios' ? 'animate Apple' : 'animate ' + ms);
    }),
  };
}
const maps: ReturnType<typeof makeMap>[] = [];
let tree: ReactTestRenderer;
const current = () => maps.at(-1)!;
const host = () => tree.root.findByType('MapView');
const ready = () => act(() => { host().props.onMapReady?.(); });
const press = (accessibilityLabel: string) => act(() => { tree.root.findByProps({ accessibilityLabel }).props.onPress(); });
const screen = (course: CourseKey, hole: number, tee: string, player: LatLon | null = null) =>
  createElement(NativeHoleFlyover, { course, hole, tee, player });
function update(...args: Parameters<typeof screen>) {
  act(() => { tree.update(screen(...args)); });
  ready();
}
function expectFrame(course: CourseKey, hole: number, tee: string, pitch: number) {
  const g = playHoleGeometry(course, hole, tee)!;
  const expected = playCamera({ tee: g.line[0]!, green: g.line.at(-1)!, bearing: g.bearing,
    holeYards: g.modeledCardYards ?? g.holeYards, pitch });
  expect(host().props.initialCamera).toMatchObject({
    center: { latitude: expected.center.lat, longitude: expected.center.lon },
    heading: expected.heading, pitch,
  });
}

describe.each(['ios', 'android'])('native map continuity on %s', os => {
  beforeEach(() => {
    platform.OS = os;
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.useFakeTimers();
    maps.length = 0;
    act(() => {
      tree = create(screen('auburn', 1, 'white'), {
        createNodeMock: ({ type }) => {
          if (type !== 'MapView') return null;
          maps.push(makeMap());
          return current();
        },
      });
    });
    ready();
  });
  afterEach(() => {
    act(() => tree.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('rejects late gestures even after returning to the same view ID, but honors a current drag', () => {
    const stale = host().props;
    update('auburn', 2, 'white');
    update('auburn', 1, 'white');
    press('Flyover');
    act(() => {
      stale.onTouchStart();
      stale.onPanDrag();
      stale.onPress({ nativeEvent: { coordinate: { latitude: 0, longitude: 0 } } });
      vi.advanceTimersByTime(3500);
    });
    expect(current().animateCamera).toHaveBeenCalledTimes(3);
    press('Flyover');
    act(() => vi.advanceTimersByTime(300));
    act(() => host().props.onPanDrag());
    act(() => vi.runAllTimers());
    expect(current().animateCamera).toHaveBeenCalledTimes(4);
  });

  it('waits for this map to be ready and discards early commands and stale readiness', () => {
    const stale = host().props;
    act(() => tree.update(screen('auburn', 2, 'white')));
    act(() => { stale.onMapReady?.(); });
    for (const label of ['Switch to 2D overhead', 'Tee View', 'Flyover']) press(label);
    act(() => vi.advanceTimersByTime(4000));
    expect(current().commands).toEqual([]);
    expectFrame('auburn', 2, 'white', PLAY_PITCH);
    ready();
    expect(current().commands).toEqual([]);
    press('Flyover');
    act(() => vi.advanceTimersByTime(1166));
    expect(current().animateCamera).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(1));
    expect(current().animateCamera).toHaveBeenCalledTimes(2);
    act(() => vi.advanceTimersByTime(1167));
    expect(current().animateCamera).toHaveBeenCalledTimes(3);
  });

  it('aims GPS arcs at the green independently of the camera and restores estimates on manual input or expiry', async () => {
    const g = playHoleGeometry('auburn', 1, 'white')!;
    const fix = destinationPoint(g.line[0]!, g.bearing + 90, 35);
    const mid = () => tree.root.findAllByType('Polyline')[0]!.props.coordinates[14];
    function Play({ player }: { player: LatLon | null }) {
      const checked = useHoleDecision({ courseId: 'auburn', roundId: 'fiction', hole: 1, tee: 'white',
        policy: PRACTICE_POLICY, cardYards: 400,
        gps: player ? { yards: distanceYards(player, g.line.at(-1)!), time: Date.now() } : null });
      return createElement(Fragment, null, checked.editor, screen('auburn', 1, 'white', checked.gps ? player : null));
    }
    watch.mockReset().mockResolvedValue({ remove: vi.fn() });
    const stop = subscribeGps(player => act(() => tree.update(createElement(Play, { player }))));
    try {
      await vi.waitFor(() => expect(watch).toHaveBeenCalled());
      ready();
      const teeArc = mid();
      const map = current();
      watch.mock.calls[0]![1]({ timestamp: Date.now(), coords: { latitude: fix.lat, longitude: fix.lon, accuracy: 4 } });
      const gpsArc = mid();
      expect(shotBearing([fix, { lat: gpsArc.latitude, lon: gpsArc.longitude }])).toBeCloseTo(shotBearing([fix, g.line.at(-1)!])!, 4);
      expectFrame('auburn', 1, 'white', PLAY_PITCH);
      const enter = (text: string) => act(() => tree.root.findByProps({ accessibilityLabel: 'Current shot distance' }).props.onChangeText(text));
      enter('120');
      expect(mid()).toEqual(teeArc);
      enter('');
      expect(mid()).toEqual(gpsArc);
      act(() => vi.advanceTimersByTime(GPS_DISPLAY_POLICY.maxAgeMs));
      expect(mid()).toEqual(teeArc);
      expect(current()).toBe(map);
      expect(map.commands).toEqual([]);
    } finally { stop(); }
  });

  it('keeps polygons while showing only current and forward estimates from the active origin', () => {
    const box = (lat: number) => [ { lat, lon: -0.0001 }, { lat, lon: 0.0001 },
      { lat: lat + 0.0002, lon: 0.0001 }, { lat: lat + 0.0002, lon: -0.0001 } ];
    const rings = [box(-0.001), box(-0.0001), box(0.001)];
    const draw = (player: LatLon | null) => act(() => tree.update(createElement(HoleMap, {
      playView: { id: 'fiction', modeledCardYards: 400 }, line: [{ lat: 0, lon: 0 }, { lat: 0.003, lon: 0 }],
      player, fairways: [], green: [], bunkers: rings, hazards: [], ellipse: null, dispersionLine: [],
      measure: [], onTap: vi.fn(), rawLabel: '', playsLabel: '', featuresVerified: true,
    })));
    const labels = () => tree.root.findAllByType('Text').map(n => String(n.props.children)).filter(t => t.startsWith('Bunker'));
    draw(null);
    expect(tree.root.findAllByType('Polygon')).toHaveLength(3);
    expect(labels()).toEqual([expect.stringMatching(/^Bunker Est. 0–/), expect.stringMatching(/^Bunker Est. 122–/)]);
    draw({ lat: 0.0005, lon: 0 });
    expect(labels()).toEqual([expect.stringMatching(/^Bunker Est. 61–/)]);
    draw({ lat: 0.002, lon: 0 });
    expect(labels()).toEqual([]);
    expect(tree.root.findAllByType('Polygon')).toHaveLength(3);
  });

  it('keeps a pan through GPS changes and ordinary renders, reframes Next, back and course changes in 2D', () => {
    const first = current();
    expectFrame('auburn', 1, 'white', PLAY_PITCH);
    press('Switch to 2D overhead');
    expect(first.animateCamera.mock.calls.at(-1)![0].pitch).toBe(FLAT_PITCH);
    first.animateCamera.mockClear();
    act(() => host().props.onPanDrag());
    const g = playHoleGeometry('auburn', 1, 'white')!;
    update('auburn', 1, 'white', destinationPoint(g.line[0]!, g.bearing, 25));
    update('auburn', 1, 'white');
    update('auburn', 1, 'white');
    expect(maps).toHaveLength(1);
    expect(first.animateCamera).not.toHaveBeenCalled();
    expect(first.setCamera).not.toHaveBeenCalled();
    expect(host().props.camera).toBeUndefined();
    update('auburn', 2, 'white');
    expectFrame('auburn', 2, 'white', FLAT_PITCH);
    update('auburn', 1, 'white');
    update('high-cedars', 1, 'white');
    expect(maps).toHaveLength(4);
    expectFrame('high-cedars', 1, 'white', FLAT_PITCH);
    press('Switch to 3D angled view');
    expect(current().animateCamera.mock.calls[0]![0].pitch).toBe(PLAY_PITCH);
  });

  it('places the start immediately and animates only the timed legs on the selected platform', () => {
    expect(host().props.mapType).toBe(os === 'ios' ? 'satelliteFlyover' : 'satellite');
    press('Flyover');
    expect(current().commands).toEqual(['set']);
    expect(current().setCamera).toHaveBeenCalledWith(expect.objectContaining({ pitch: TEE_PITCH }));
    act(() => vi.runAllTimers());
    expect(current().commands).toEqual(os === 'ios'
      ? ['set', 'animate Apple', 'animate Apple', 'animate Apple']
      : ['set', 'animate 1167', 'animate 1167', 'animate 1166']);
    expect(current().animateCamera.mock.calls.every(([, opts]) => (opts?.duration ?? 0) > 0)).toBe(true);
  });

  it('never writes an old camera over a continuing same-hole drag', async () => {
    press('Flyover');
    act(() => vi.advanceTimersByTime(300));
    const first = current();
    first.commands.length = 0;
    act(() => host().props.onTouchStart());
    act(() => host().props.onPanDrag());
    update('auburn', 1, 'white', playHoleGeometry('auburn', 1)!.line[0]!);
    act(() => host().props.onPanDrag());
    await act(async () => { first.snapshot.resolve({ pitch: 31 }); });
    act(() => vi.runAllTimers());
    expect(current()).toBe(first);
    expect(first.commands).toEqual([]);
    expect(first.getCamera).not.toHaveBeenCalled();
  });

  it('cancels old flyover steps on Next, then lets the new flyover finish', () => {
    press('Flyover');
    act(() => vi.advanceTimersByTime(300));
    const old = current();
    const count = old.animateCamera.mock.calls.length;
    update('auburn', 2, 'white');
    expect(current()).not.toBe(old);
    act(() => vi.runAllTimers());
    expect(old.animateCamera).toHaveBeenCalledTimes(count);
    expect(current().animateCamera).not.toHaveBeenCalled();
    press('Flyover');
    act(() => vi.runAllTimers());
    expect(current().setCamera).toHaveBeenCalledOnce();
    expect(current().animateCamera).toHaveBeenCalledTimes(3);
    expect(current().animateCamera.mock.calls.at(-1)![0]).toEqual(host().props.initialCamera);
  });

  it('ignores a late drag cancellation after switching tees and preserves Tee View', async () => {
    press('Flyover');
    const first = current();
    first.commands.length = 0;
    act(() => host().props.onPanDrag());
    update('auburn', 1, 'gold');
    expect(current()).not.toBe(first);
    expectFrame('auburn', 1, 'gold', PLAY_PITCH);
    press('Tee View');
    await act(async () => { first.snapshot.resolve({ pitch: 31 }); });
    act(() => vi.runAllTimers());
    expect(first.commands).toEqual([]);
    expect(current().commands).toHaveLength(1);
    expect(current().animateCamera.mock.calls[0]![0].pitch).toBe(TEE_PITCH);
  });

  it('moves arcs with the selected estimate, never draws a driver total or a fictitious back tee', () => {
    const arc = () => tree.root.findAllByType('Polyline')[0]?.props.coordinates[14];
    const white = arc();
    expect(white).toBeTruthy();
    update('auburn', 1, 'gold');
    expect(arc()).not.toEqual(white);
    expect(JSON.stringify(tree.toJSON())).not.toContain('Driver 221');
    expect(JSON.stringify(tree.toJSON())).toContain('From estimated tee');
    update('auburn', 1, 'blue');
    expect(arc()).toBeUndefined();
    expect(JSON.stringify(tree.toJSON())).toContain('Tee unmapped');
    const g = playHoleGeometry('auburn', 1)!;
    update('auburn', 1, 'blue', g.line[0]!);
    expect(arc()).toBeTruthy();
    expect(JSON.stringify(tree.toJSON())).toContain('From GPS');
    update('auburn', 1, 'blue', g.line.at(-1)!);
    expect(arc()).toBeUndefined();
    update('auburn', 1, 'blue', null);
    expect(arc()).toBeUndefined();
  });

  it('keeps Auburn 1 free of neighboring pills and labels Auburn 6 ranges as estimates only', () => {
    const ranges = () => tree.root.findAllByType('Text')
      .map(node => String(node.props.children)).filter(text => /^(Bunker|Hazard)/.test(text));
    expect(ranges()).toEqual([]);
    update('auburn', 6, 'gold');
    expect(ranges().length).toBeGreaterThan(0);
    expect(ranges().every(label => label.includes('Est.'))).toBe(true);
    update('auburn', 6, 'blue');
    expect(ranges()).toEqual([]);
    const g = playHoleGeometry('auburn', 6)!;
    update('auburn', 6, 'blue', g.line[0]!);
    expect(ranges().length).toBeGreaterThan(0);
    expect(ranges().every(label => label.includes('Est.'))).toBe(true);
    update('auburn', 6, 'blue', destinationPoint(g.line[0]!, g.bearing + 180, 2000));
    expect(ranges()).toEqual([]);
  });

  it('stops flyover camera writes when play unmounts after Exit', () => {
    press('Flyover');
    act(() => vi.advanceTimersByTime(300));
    const map = current();
    const writes = map.animateCamera.mock.calls.length + map.setCamera.mock.calls.length;
    act(() => tree.unmount());
    act(() => vi.runAllTimers());
    expect(map.animateCamera.mock.calls.length + map.setCamera.mock.calls.length).toBe(writes);
    act(() => {
      tree = create(screen('auburn', 1, 'white'), {
        createNodeMock: ({ type }) => {
          if (type !== 'MapView') return null;
          maps.push(makeMap());
          return current();
        },
      });
    });
  });

  it('lands quick repeated Next taps on the last hole with no leftover flyover', () => {
    press('Flyover');
    act(() => vi.advanceTimersByTime(150));
    const first = current();
    const firstWrites = first.animateCamera.mock.calls.length;
    act(() => {
      tree.update(screen('auburn', 2, 'white'));
      tree.update(screen('auburn', 3, 'white'));
      tree.update(screen('auburn', 4, 'white'));
    });
    ready();
    act(() => vi.runAllTimers());
    expect(first.animateCamera.mock.calls.length).toBe(firstWrites);
    expect(current()).not.toBe(first);
    expect(current().animateCamera).not.toHaveBeenCalled();
    expectFrame('auburn', 4, 'white', PLAY_PITCH);
    expect(JSON.stringify(tree.toJSON())).toContain('From estimated tee');
  });

  it('ignores GPS that the current hole green readout would reject', () => {
    const hole1 = playHoleGeometry('auburn', 1, 'white')!;
    const offLine = destinationPoint(hole1.line[0]!, hole1.bearing + 90, 200);
    const hole8Tee = playHoleGeometry('auburn', 8)!.line[0]!;
    expect(glanceGreenYards(AUBURN_KEY, 1, offLine)).toBeNull();
    expect(glanceGreenYards(AUBURN_KEY, 1, hole8Tee)).toBeNull();
    update('auburn', 1, 'white', offLine);
    expect(JSON.stringify(tree.toJSON())).toContain('GPS off this hole. Card yardage.');
    expect(JSON.stringify(tree.toJSON())).not.toContain('From GPS');
    update('auburn', 1, 'white', hole8Tee);
    expect(JSON.stringify(tree.toJSON())).toContain('GPS off this hole. Card yardage.');
    expect(JSON.stringify(tree.toJSON())).not.toContain('From GPS');
    const onHole = destinationPoint(hole1.line[0]!, hole1.bearing, 40);
    expect(glanceGreenYards(AUBURN_KEY, 1, onHole)).toBeTruthy();
    update('auburn', 1, 'white', onHole);
    expect(JSON.stringify(tree.toJSON())).toContain('From GPS');
  });
});

describe('play screens pass only accepted GPS into the native map', () => {
  it('gates Auburn and High Cedars player props on the same GPS decision as the green readout', () => {
    for (const file of ['auburn/play.tsx', 'cedars/play.tsx']) {
      const source = readFileSync(join(here, '../app', file), 'utf8');
      expect(source).toContain('player={checked.manual ? null : location.player}');
      expect(source).toContain('gps={checked.gps && checked.decision.rawYards != null ? green : null}');
      expect(source).toContain('playHoleGps(');
    }
  });
});
