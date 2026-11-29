import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readSwingMemory, SWING_MEMORY_KEY, writeSwingMemory } from '../src/swing/memory';

describe('swing check prototype', () => {
  it('stores the caddie line and not the clip', () => {
    const saved: Record<string, string> = {};
    const store = {
      getItem: (key: string) => saved[key] ?? null,
      setItem: (key: string, value: string) => {
        saved[key] = value;
      },
      removeItem: (key: string) => {
        delete saved[key];
      },
      clear: () => undefined,
      key: () => null,
      length: 0,
    };
    const previous = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store });
    writeSwingMemory({
      line: 'Estimated tempo 4.0 to 1. Backswing 800 ms, downswing 200 ms.',
      flaws: [],
      updatedAt: '2026-11-29T00:00:00.000Z',
    });
    expect(readSwingMemory()?.line).toContain('4.0');
    expect(saved[SWING_MEMORY_KEY]).not.toMatch(/\.mov|video|uri/i);
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: previous });
  });

  it('keeps Vision off the JavaScript app and gates capture at 13', () => {
    const mobile = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { dependencies: Record<string, string> };
    expect(mobile.dependencies['coopr-swing-vision']).toBeUndefined();
    const screen = readFileSync(new URL('../app/swing.tsx', import.meta.url), 'utf8');
    expect(screen).toContain('I am 13 or older');
    expect(screen).toContain('The clip stays on this phone');
    expect(screen).toContain('PROTOTYPE');
    const swift = readFileSync(new URL('../modules/coopr-swing-vision/ios/CooprSwingVisionModule.swift', import.meta.url), 'utf8');
    expect(swift).toContain('VNDetectHumanBodyPoseRequest');
    expect(swift).toContain('VNDetectHumanBodyPose3DRequest');
    expect(swift).toContain('iOS 17');
    const banned = /Sway Gap|SAMI|Swing Score|Roast My Swing|clubhead speed|club path/i;
    expect(screen).not.toMatch(banned);
    expect(swift).not.toMatch(banned);
  });
});
