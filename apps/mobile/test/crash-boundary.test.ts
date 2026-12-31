(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { createElement, type ReactNode } from 'react';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

vi.mock('react-native', () => ({
  View: 'View',
  Text: 'Text',
  Pressable: 'Pressable',
}));

vi.mock('expo-router', () => ({
  router: { replace: vi.fn() },
}));

vi.mock('../src/error-reporter', () => ({
  reportCaughtError: vi.fn(async () => ({})),
}));

import { AppErrorBoundary } from '../src/app-error-boundary';
import { CrashRecovery } from '../src/crash-recovery';
import { router } from 'expo-router';

const here = dirname(fileURLToPath(import.meta.url));

function Boom({ fail }: { fail: boolean }): ReactNode {
  if (fail) throw new Error('render failed');
  return createElement('Text', null, 'round still here');
}

afterEach(() => {
  vi.clearAllMocks();
});

describe('root error boundary', () => {
  it('shows recovery, keeps the saved-round promise, and retries without clearing scores', async () => {
    let tree: ReactTestRenderer | undefined;
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => {
      tree = create(createElement(AppErrorBoundary, null, createElement(Boom, { fail: true })));
    });
    const text = JSON.stringify(tree!.toJSON());
    expect(text).toContain('Something went wrong');
    expect(text).toContain('Your saved round is still on this phone.');
    expect(text).toContain('Try again');
    expect(text).toContain('Go home');
    expect(text).not.toContain('Clear scores');
    expect(text).not.toContain('New round');
    const retry = tree!.root.findAll((node) => node.props.accessibilityLabel === 'Try again')[0];
    await act(async () => {
      tree!.update(createElement(AppErrorBoundary, null, createElement(Boom, { fail: false })));
      retry?.props.onPress();
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('round still here');
    spy.mockRestore();
  });

  it('goes home without a round-reset control', async () => {
    let tree: ReactTestRenderer | undefined;
    await act(async () => {
      tree = create(
        createElement(CrashRecovery, {
          retry: () => {},
          goHome: () => {
            router.replace('/');
          },
        }),
      );
    });
    const home = tree!.root.findAll((node) => node.props.accessibilityLabel === 'Go home')[0];
    await act(async () => {
      home?.props.onPress();
    });
    expect(router.replace).toHaveBeenCalledWith('/');
  });

  it('wires the root layout to the boundary and does not mention clearing a round', () => {
    const layout = readFileSync(join(here, '../app/_layout.tsx'), 'utf8');
    expect(layout).toContain('AppErrorBoundary');
    expect(layout).toContain('export function ErrorBoundary');
    expect(layout).toContain('installErrorCapture');
    expect(layout).toContain('CrashRecovery');
    expect(layout).not.toContain('startNewRound');
    expect(layout).not.toContain('Clear scores');
    const recovery = readFileSync(join(here, '../src/crash-recovery.tsx'), 'utf8');
    expect(recovery).not.toMatch(/—/);
    expect(recovery).toContain('Your saved round is still on this phone.');
  });
});
