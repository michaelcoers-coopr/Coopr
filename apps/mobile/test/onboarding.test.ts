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
  const input = (field: string) => tree.root.findByProps({ accessibilityLabel: field + ', your entry' });
  const submit = (field: string) => act(async () => input(field).props.onSubmitEditing());
  const nodes = new Map<string, { focus: ReturnType<typeof vi.fn>; blur: ReturnType<typeof vi.fn> }>();
  const edit = (label: string, text: string) => act(async () => {
    tree.root.findByProps({ accessibilityLabel: label + ', your entry' }).props.onChangeText(text);
  });
  const press = (label: string) => act(async () => { tree.root.findByProps({ label }).props.onPress(); });

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    await act(async () => { tree = create(createElement(OnboardScreen), {
      createNodeMock(element) {
        const ref = { focus: vi.fn(), blur: vi.fn() };
        nodes.set((element.props as { accessibilityLabel: string }).accessibilityLabel, ref);
        return ref;
      },
    }); });
  });
  afterEach(async () => {
    await act(async () => tree.unmount());
    nodes.clear();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps the guide optional, announces its state and lets Skip discard a draft while expanded', async () => {
    const guide = () => tree.root.findByProps({ accessibilityLabel: 'Get your first club pick' });
    expect(guide().props.accessibilityState.expanded).toBe(false);
    await edit('Handicap', '65');
    await act(async () => guide().props.onPress());
    expect(guide().props.accessibilityState.expanded).toBe(true);
    const contents = JSON.stringify(tree.toJSON());
    expect(contents).toContain('Log a measured carry');
    expect(contents).toContain('Competition · distance only” hides club advice');
    expect(controls.finishOnboarding).not.toHaveBeenCalled();
    await press('Skip');
    expect(controls.finishOnboarding).toHaveBeenCalledWith(blankEntry);
    expect(controls.replace).toHaveBeenCalledWith('/');
  });

  it('moves keyboard focus in order and Done closes the keyboard without silently saving', async () => {
    expect(input('Name').props.returnKeyType).toBe('next');
    await submit('Name');
    expect(nodes.get('Handicap, your entry')?.focus).toHaveBeenCalledOnce();
    await edit('Handicap', '55');
    await submit('Handicap');
    expect(nodes.get('Driver speed, your entry')?.focus).not.toHaveBeenCalled();
    expect(controls.announce).toHaveBeenCalledWith(expect.stringContaining('Handicap'));
    await edit('Handicap', '−1,5');
    await submit('Handicap');
    expect(nodes.get('Driver speed, your entry')?.focus).toHaveBeenCalledOnce();
    expect(input('Driver speed').props.returnKeyType).toBe('done');
    await submit('Driver speed');
    expect(nodes.get('Driver speed, your entry')?.blur).toHaveBeenCalledOnce();
    expect(controls.finishOnboarding).not.toHaveBeenCalled();
    await press('Save');
    expect(controls.finishOnboarding).toHaveBeenCalledWith({ ...blankEntry, handicap: -1.5 });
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
