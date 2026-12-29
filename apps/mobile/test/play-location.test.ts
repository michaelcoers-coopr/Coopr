import { createElement, useEffect } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AdviceMode } from '@coopr/engine';
import type { LatLon } from '@coopr/domain';
import { usePlayLocation } from '../src/use-play-location';

const mobile = vi.hoisted(() => ({
  focused: true,
  state: 'active',
  listeners: new Set<() => void>(),
  watches: [] as { emit: (fix: LatLon | null, time: number | null) => void; stop: ReturnType<typeof vi.fn> }[],
}));
vi.mock('expo-router', () => ({
  useFocusEffect: (effect: () => () => void) =>
    useEffect(() => (mobile.focused ? effect() : undefined), [effect, mobile.focused]),
}));
vi.mock('react-native', () => ({
  AppState: {
    get currentState() {
      return mobile.state;
    },
    addEventListener: (_: string, cb: () => void) => {
      mobile.listeners.add(cb);
      return { remove: () => mobile.listeners.delete(cb) };
    },
  },
}));
vi.mock('../src/gps-fix', () => ({
  subscribeGps: (fix: (p: LatLon | null) => void, time: (t: number | null) => void) => {
    const stop = vi.fn();
    time(null);
    fix(null);
    mobile.watches.push({
      stop,
      emit: (p, t) => {
        time(t);
        fix(p);
      },
    });
    return stop;
  },
}));

let tree: ReactTestRenderer;
let location: ReturnType<typeof usePlayLocation>;
const point = { lat: 47, lon: -122 };
function Probe({ hole, mode, confirmed }: { hole: number; mode: AdviceMode; confirmed: boolean }) {
  location = usePlayLocation(hole, mode, confirmed);
  return null;
}
const render = (hole = 1, mode: AdviceMode = 'practice', confirmed = true) =>
  createElement(Probe, { hole, mode, confirmed });
async function state(value: string) {
  await act(async () => {
    mobile.state = value;
    mobile.listeners.forEach((fn) => fn());
  });
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  mobile.state = 'active';
  mobile.focused = true;
  mobile.watches.length = 0;
});
afterEach(async () => {
  await act(async () => tree.unmount());
  vi.unstubAllGlobals();
  expect(mobile.listeners.size).toBe(0);
});

it('clears GPS and aborts practice weather when hidden, then ignores the previous watcher', async () => {
  await act(async () => {
    tree = create(render());
  });
  const first = mobile.watches[0]!;
  const session = location.weatherSession!;
  await act(async () => first.emit(point, 1000));
  expect(location).toMatchObject({ player: point, gpsObservedAt: 1000 });
  await state('inactive');
  expect(session.aborted).toBe(true);
  await state('background');
  expect(first.stop).toHaveBeenCalledOnce();
  expect(location).toEqual({ player: null, gpsObservedAt: null, weatherSession: null });
  await state('active');
  await state('active');
  expect(mobile.watches).toHaveLength(2);
  await act(async () => first.emit(point, 2000));
  expect(location.player).toBeNull();
  expect(location.weatherSession?.aborted).toBe(false);
  await act(async () => mobile.watches[1]!.emit(point, 3000));
  expect(location.gpsObservedAt).toBe(3000);
});

it('stops on navigation away even if Home leaves Full Tools mounted', async () => {
  await act(async () => {
    tree = create(render());
  });
  const signal = location.weatherSession!;
  mobile.focused = false;
  await act(async () => tree.update(render()));
  expect(signal.aborted).toBe(true);
  expect(mobile.watches[0]!.stop).toHaveBeenCalledOnce();
  await state('active');
  expect(mobile.watches).toHaveLength(1);
  mobile.focused = true;
  await act(async () => tree.update(render()));
  expect(mobile.watches).toHaveLength(2);
  expect(location.player).toBeNull();
});

it('stops location updates when the round turns GPS off', async () => {
  await act(async () => {
    tree = create(render());
  });
  expect(mobile.watches).toHaveLength(1);
  await act(async () => tree.update(render(1, 'practice', false)));
  expect(mobile.watches[0]!.stop).toHaveBeenCalledOnce();
  expect(location.player).toBeNull();
});

it('never starts in the background, before opting in or after opting out', async () => {
  mobile.state = 'background';
  await act(async () => {
    tree = create(render());
  });
  await act(async () => tree.update(render(1, 'distance_only', false)));
  await state('active');
  await act(async () => tree.update(render(1, 'practice', false)));
  expect(mobile.watches).toHaveLength(0);
  expect(location.weatherSession).toBeNull();
});

it('discards the previous hole and drops stale watches after route changes', async () => {
  await act(async () => {
    tree = create(render());
  });
  const prior = location.weatherSession!;
  await act(async () => mobile.watches[0]!.emit(point, 1000));
  await act(async () => tree.update(render(2)));
  expect(prior.aborted).toBe(true);
  expect(location.player).toBeNull();
  const current = location.weatherSession!;
  await act(async () => tree.update(render(2, 'distance_only')));
  expect(current.aborted).toBe(true);
  expect(location.weatherSession?.aborted).toBe(false);
  await act(async () => mobile.watches[2]!.emit(point, 3000));
  expect(location.player).toEqual(point);
  await act(async () => tree.update(render(2, 'devices_prohibited')));
  expect(mobile.watches[2]!.stop).toHaveBeenCalledOnce();
  expect(location.player).toBeNull();
});
