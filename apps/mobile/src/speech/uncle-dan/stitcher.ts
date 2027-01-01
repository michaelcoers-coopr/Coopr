export const CLIP_GAP_MS = 140;
export const CLIP_FADE_MS = 12;

export interface ClipPlayer {
  play(id: string, onStart?: () => void): Promise<void>;
  stop(): void;
}

export interface StitchClock {
  wait(ms: number): Promise<void>;
}

const defaultClock: StitchClock = {
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/** Play clips in order with a short silence between them. Stop cancels the rest. */
export async function stitchClips(
  ids: readonly string[],
  player: ClipPlayer,
  onStart?: () => void,
  clock: StitchClock = defaultClock,
  gapMs = CLIP_GAP_MS,
): Promise<void> {
  let started = false;
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i]!;
    await player.play(id, () => {
      if (started) return;
      started = true;
      onStart?.();
    });
    if (i < ids.length - 1 && gapMs > 0) await clock.wait(gapMs);
  }
}

export function stitchPlan(ids: readonly string[], gapMs = CLIP_GAP_MS): { ids: string[]; gapMs: number; steps: Array<{ kind: 'clip' | 'gap'; id?: string; ms?: number }> } {
  const steps: Array<{ kind: 'clip' | 'gap'; id?: string; ms?: number }> = [];
  ids.forEach((id, index) => {
    steps.push({ kind: 'clip', id });
    if (index < ids.length - 1) steps.push({ kind: 'gap', ms: gapMs });
  });
  return { ids: [...ids], gapMs, steps };
}
