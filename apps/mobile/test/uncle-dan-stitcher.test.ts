import { describe, expect, it } from 'vitest';
import { CLIP_GAP_MS, cancelClipSequence, stitchClips, stitchPlan, type ClipPlayer } from '../src/speech/uncle-dan/stitcher';

describe('Uncle Dan stitcher', () => {
  it('plays clips in order with a silence gap between them', async () => {
    const played: string[] = [];
    const waits: number[] = [];
    const player: ClipPlayer = {
      play: async (id, onStart) => {
        played.push(id);
        onStart?.();
      },
      stop: () => undefined,
    };
    let started = 0;
    await stitchClips(
      ['TPLCALL-0003', 'ATOMYARDS-0156', 'ATOMCLUB-0037'],
      player,
      () => {
        started += 1;
      },
      {
        wait: async (ms) => {
          waits.push(ms);
        },
      },
    );
    expect(played).toEqual(['TPLCALL-0003', 'ATOMYARDS-0156', 'ATOMCLUB-0037']);
    expect(waits).toEqual([CLIP_GAP_MS, CLIP_GAP_MS]);
    expect(started).toBe(1);
    expect(stitchPlan(played).steps.map((step) => step.kind)).toEqual(['clip', 'gap', 'clip', 'gap', 'clip']);
  });

  it('starts no further clip after cancel', async () => {
    const played: string[] = [];
    let release: (() => void) | undefined;
    const player: ClipPlayer = {
      play: (id) =>
        new Promise((resolve, reject) => {
          played.push(id);
          if (id !== 'B') {
            resolve();
            return;
          }
          release = () => reject(new Error('Clip playback cancelled.'));
        }),
      stop: () => {
        release?.();
      },
    };
    const running = stitchClips(['A', 'B', 'C', 'D'], player, undefined, {
      wait: async () => undefined,
    });
    for (let i = 0; i < 20 && !played.includes('B'); i++) await Promise.resolve();
    expect(played).toEqual(['A', 'B']);
    cancelClipSequence();
    await running;
    expect(played).toEqual(['A', 'B']);
    expect(played).not.toContain('C');
    expect(played).not.toContain('D');
  });
});
