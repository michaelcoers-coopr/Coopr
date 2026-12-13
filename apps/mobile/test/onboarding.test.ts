import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OnboardScreen from '../app/onboard';
import { validateProfile } from '../src/onboarding';

const controls = vi.hoisted(() => ({ finishOnboarding: vi.fn(), replace: vi.fn(), announce: vi.fn() }));
vi.mock('../src/local-store', () => ({ useLocalStore: () => controls }));
vi.mock('expo-router', () => ({ router: controls, Stack: { Screen: 'StackScreen' } }));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
vi.mock('react-native', () => ({
  Platform: { OS: 'ios' }, AccessibilityInfo: { announceForAccessibility: controls.announce },
  Pressable: 'Pressable', TextInput: 'TextInput', Text: 'Text', View: 'View', ScrollView: 'ScrollView',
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
    'rejects invalid handicaps including %s', (handicap) => {
      expect(validateProfile({ ...empty, handicap })).toMatchObject({ field: 'handicap' });
    },
  );
  it.each(['0x60', '1e2', '100 mph', '39,99', '140.1', '-80', '9'.repeat(500)])(
    'rejects invalid speed %s', (driverSpeed) => {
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

describe('first-run save and skip', () => {
  let tree: ReactTestRenderer;
  const edit = (label: string, text: string) => act(async () => {
    tree.root.findByProps({ accessibilityLabel: label + ', your entry' }).props.onChangeText(text);
  });
  const press = (label: string) => act(async () => { tree.root.findByProps({ label }).props.onPress(); });

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    await act(async () => { tree = create(createElement(OnboardScreen)); });
  });
  afterEach(async () => {
    await act(async () => tree.unmount());
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('passes a completely blank profile through Save without invented values', async () => {
    await press('Save');
    expect(controls.finishOnboarding).toHaveBeenCalledWith(blankEntry);
    expect(controls.replace).toHaveBeenCalledWith('/');
  });

  it('announces a failed save, allows correction and sends zero and decimal comma to the local store', async () => {
    await edit('Name', ' Demo ');
    await edit('Handicap', '0x10');
    await edit('Driver speed', '95,5');
    await press('Save');
    expect(controls.finishOnboarding).not.toHaveBeenCalled();
    expect(controls.replace).not.toHaveBeenCalled();
    expect(controls.announce).toHaveBeenCalledWith(expect.stringContaining('Handicap'));
    expect(tree.root.findByProps({ accessibilityRole: 'alert' }).props.children).toContain('Handicap');
    await edit('Handicap', '0');
    expect(tree.root.findAllByProps({ accessibilityRole: 'alert' })).toHaveLength(0);
    await press('Save');
    expect(controls.finishOnboarding).toHaveBeenCalledTimes(1);
    expect(controls.finishOnboarding).toHaveBeenCalledWith({ name: 'Demo', handicap: 0, driverSpeed: 95.5 });
    expect(controls.replace).toHaveBeenCalledWith('/');
  });

  it('skips invalid and valid draft fields together without writing either value', async () => {
    await edit('Name', 'Demo');
    await edit('Driver speed', '141');
    await press('Save');
    expect(controls.announce).toHaveBeenCalledWith(expect.stringContaining('Driver speed'));
    await press('Skip');
    expect(controls.finishOnboarding).toHaveBeenCalledTimes(1);
    expect(controls.finishOnboarding).toHaveBeenCalledWith(blankEntry);
    expect(controls.replace).toHaveBeenCalledWith('/');
  });
});
