import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hydrateAgeGate, installAgeFileStore, readAgeGate, readSwingMemory, saveAgeGate, SWING_AGE_KEY, SWING_MEMORY_KEY, writeAgeGate, writeSwingMemory } from '../src/swing/memory';
import { recordedRead, sampleRead } from '../src/swing/read';

describe('swing check prototype', () => {
  it('stores the caddie line and not the clip', async () => {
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
    writeAgeGate(true);
    expect(readAgeGate()).toBe(true);
    expect(saved[SWING_AGE_KEY]).toBe('yes');
    writeAgeGate(false);
    expect(readAgeGate()).toBe(false);
    expect(saved[SWING_AGE_KEY]).not.toMatch(/\.mov|uri/i);
    let file: string | null = null;
    installAgeFileStore({
      read: async () => file,
      write: async (value) => {
        file = value;
      },
    });
    await saveAgeGate(false);
    delete saved[SWING_AGE_KEY];
    expect(await hydrateAgeGate()).toBe(false);
    expect(file).toBe('no');
    installAgeFileStore(null);
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: previous });
  });

  it('keeps Vision off the JavaScript app and gates capture at 13', () => {
    const mobile = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { dependencies: Record<string, string> };
    expect(mobile.dependencies['coopr-swing-vision']).toBeUndefined();
    const screen = readFileSync(new URL('../app/swing.tsx', import.meta.url), 'utf8');
    expect(screen).toContain('I am 13 or older');
    expect(screen).toContain('The clip stays on this phone');
    expect(screen).toContain('PROTOTYPE');
    expect(screen).toContain('Allow the camera');
    expect(screen).toContain('Camera access is off');
    expect(screen).toContain('Retake');
    expect(screen).toContain('Try a sample');
    expect(screen).toContain('Read the clip');
    expect(screen).toContain('scrollToEnd');
    expect(screen).toContain("router.replace('/')");
    expect(screen).toContain('saveAgeGate');
    expect(screen).toContain('hydrateAgeGate');
    expect(screen).toContain('cannot set the frame rate');
    expect(screen).not.toContain('fullBodyInFrame(frames[0], 400, 480)');
    expect(screen).toContain('clipSize.width');
    expect(screen).toContain('Backswing time divided by downswing time.');
    expect(screen).toContain('Estimated, in body heights. Not yards.');
    expect(screen).not.toContain('Body heights, not yards.');
    expect(readFileSync(new URL('../src/design/floating-ask.tsx', import.meta.url), 'utf8')).toContain("root === 'swing'");
    const sample = sampleRead();
    expect(sample.source).toBe('sample');
    expect(sample.note).toContain('sample');
    const missing = recordedRead(null);
    expect(missing.source).toBe('unavailable');
    expect(missing.frames).toEqual([]);
    expect(missing.note).not.toContain('sample');
    const swift = readFileSync(new URL('../modules/coopr-swing-vision/ios/CooprSwingVisionModule.swift', import.meta.url), 'utf8');
    expect(swift).toContain('VNDetectHumanBodyPoseRequest');
    expect(swift).toContain('VNDetectHumanBodyPose3DRequest');
    expect(swift).toContain('iOS 17');
    expect(swift).toContain('loadTracks(withMediaType: .video)');
    expect(swift).toContain('frameStride');
    expect(swift).toContain('atan2');
    expect(swift).not.toContain('tracks(withMediaType:');
    expect(swift).toContain('preferredTransform');
    expect(swift).toContain('centerHead');
    expect(swift).not.toContain('"confidence": 1');
    expect(swift).not.toContain('(.centerHead, "nose")');
    const banned = /Sway Gap|SAMI|Swing Score|Roast My Swing|clubhead speed|club path/i;
    expect(screen).not.toMatch(banned);
    expect(swift).not.toMatch(banned);
  });
});
