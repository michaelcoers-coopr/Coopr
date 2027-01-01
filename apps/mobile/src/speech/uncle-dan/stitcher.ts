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

let sequence = 0;
let activePlayer: ClipPlayer | null = null;
let wakeGap: (() => void) | null = null;

export function cancelClipSequence(): void {
  sequence += 1;
  wakeGap?.();
  wakeGap = null;
  activePlayer?.stop();
}

/** Play clips in order with a short silence between them. Cancel stops the rest immediately. */
export async function stitchClips(
  ids: readonly string[],
  player: ClipPlayer,
  onStart?: () => void,
  clock: StitchClock = defaultClock,
  gapMs = CLIP_GAP_MS,
  isCancelled?: () => boolean,
): Promise<void> {
  const mine = ++sequence;
  activePlayer = player;
  let started = false;
  const cancelled = () => mine !== sequence || !!isCancelled?.();
  try {
    for (let i = 0; i < ids.length; i++) {
      if (cancelled()) return;
      const id = ids[i]!;
      try {
        await player.play(id, () => {
          if (cancelled() || started) return;
          started = true;
          onStart?.();
        });
      } catch (error) {
        if (cancelled()) return;
        throw error;
      }
      if (cancelled()) return;
      if (i < ids.length - 1 && gapMs > 0) {
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            if (wakeGap === finish) wakeGap = null;
            resolve();
          };
          wakeGap = finish;
          void clock.wait(gapMs).then(finish);
        });
        if (cancelled()) return;
      }
    }
  } finally {
    if (activePlayer === player && mine === sequence) activePlayer = null;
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
