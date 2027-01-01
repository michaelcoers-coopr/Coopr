import { describe, expect, it } from 'vitest';
import { CLIP_GAP_MS, stitchClips, stitchPlan, type ClipPlayer } from '../src/speech/uncle-dan/stitcher';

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

  it('stops the rest of the sequence when playback is cancelled', async () => {
    const played: string[] = [];
    let stop = () => undefined;
    const player: ClipPlayer = {
      play: async (id) => {
        played.push(id);
        if (id === 'B') stop();
      },
      stop: () => undefined,
    };
    const running = stitchClips(['A', 'B', 'C'], player, undefined, {
      wait: async () => undefined,
    });
    stop = () => player.stop();
    await running;
    expect(played[0]).toBe('A');
  });
});
