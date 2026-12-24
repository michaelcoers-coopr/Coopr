import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('expo-status-bar', () => ({ StatusBar: 'StatusBar' }));
vi.mock('../src/auburn-renders', () => ({ FittedCover: 'Cover', auburnRender: () => 1 }));
vi.mock('../src/device-store', () => ({
  subscribeDevice: () => () => {},
  readDevice: () => snapshot,
  tryUpdateDevice: (edit: any) => {
    snapshot = edit(snapshot);
    return true;
  },
}));
let snapshot: any;
import OnboardScreen from '../app/onboard';
import { validateProfile } from '../src/onboarding';

const controls = vi.hoisted(() => ({ finishOnboarding: vi.fn(), replace: vi.fn(), announce: vi.fn() }));
vi.mock('../src/local-store', () => ({ useLocalStore: () => controls }));
vi.mock('expo-router', () => ({ router: controls, Stack: { Screen: 'StackScreen' } }));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
vi.mock('react-native', () => ({
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Platform: { OS: 'ios' },
  AccessibilityInfo: { announceForAccessibility: controls.announce },
  Pressable: 'Pressable',
  TextInput: 'TextInput',
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  StyleSheet: { create: (s: unknown) => s },
}));

const empty = { name: '', handicap: '', driverSpeed: '' };
const blankEntry = { name: '', handicap: null, driverSpeed: null };

describe('optional first-run profile', () => {
  it.each([
    ['  ', '', null, null],
    ['-10', '40', -10, 40],
    ['54', '140', 54, 140],
    [' 0 ', ' 95,5 ', 0, 95.5],
    ['−1,5', '94.25', -1.5, 94.25],
    ['+.5', '105', 0.5, 105],
  ])('parses handicap %s and driver speed %s', (handicap, driverSpeed, h, s) => {
    expect(validateProfile({ name: '  Éva  ', handicap, driverSpeed })).toEqual({
      entry: { name: 'Éva', handicap: h, driverSpeed: s },
    });
  });

  it.each(['0x10', '0b11', '0o11', '1e1', 'NaN', 'Infinity', '12,3.5', '12..5', '-', '3 4', '−10.1', '55'])(
    'rejects invalid handicaps including %s',
    (handicap) => {
      expect(validateProfile({ ...empty, handicap })).toMatchObject({ field: 'handicap' });
    },
  );
  it.each(['0x60', '1e2', '100 mph', '39,99', '140.1', '-80', '9'.repeat(500)])(
    'rejects invalid speed %s',
    (driverSpeed) => {
      expect(validateProfile({ ...empty, driverSpeed })).toMatchObject({ field: 'driverSpeed' });
    },
  );
  it('preserves accented names and rejects pasted control characters or oversized values', () => {
    const name = 'É'.repeat(100);
    expect(validateProfile({ ...empty, name })).toEqual({ entry: { ...blankEntry, name } });
    for (const invalid of [name + 'x', 'Demo\nGolfer', 'Demo\0Golfer']) {
      expect(validateProfile({ ...empty, name: invalid })).toMatchObject({ field: 'name' });
    }
  });
});

describe('three steps to the first tee', () => {
  let tree: ReactTestRenderer;
  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.clearAllMocks();
    snapshot = { bag: [], settings: {} };
    await act(async () => {
      tree = create(createElement(OnboardScreen));
    });
  });
  afterEach(async () => {
    await act(async () => tree.unmount());
    vi.unstubAllGlobals();
  });
  const tap = async (label: string) =>
    act(async () =>
      tree.root
        .findAllByProps({ accessibilityLabel: label })
        .find((x) => x.props.onPress)!
        .props.onPress(),
    );
  it.each(['Under 200', '200–230', '230–260', '260+', 'No idea'])(
    'builds a bag and opens the course in three taps for %s',
    async (range) => {
      expect(tree.root.findAllByType('TextInput' as any)).toHaveLength(1);
      await tap('Next');
      await tap(range);
      await tap('Play High Cedars');
      expect(controls.finishOnboarding).toHaveBeenCalledWith(blankEntry);
      expect(controls.replace).toHaveBeenCalledWith('/cedars/play');
      expect(snapshot.bag).toHaveLength(14);
      expect(
        Object.values(snapshot.settings.numbers).every(
          (n: any) => n.source === 'estimated' && n.metric === 'total',
        ),
      ).toBe(true);
    },
  );
  it('keeps a pre-existing bag', async () => {
    snapshot.bag = [{ id: 'mine' }];
    await tap('Next');
    await tap('No idea');
    expect(snapshot.bag).toEqual([{ id: 'mine' }]);
  });
});
