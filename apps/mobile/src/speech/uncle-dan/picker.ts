import { poolIds } from './catalog';
import { historyStore } from './history-store';

export const JAB_COOLDOWN = 20;
export const LAST_AVOID = 3;

export interface PoolBag {
  remaining: string[];
  last: string[];
}

export interface PickerHistory {
  bags: Record<string, PoolBag>;
  jabCount: number;
  jabPieces: Record<string, number>;
  jabTriples: string[];
  roundId: string | null;
  roundTemplates: string[];
  callCount: number;
}

export type Rng = () => number;

export function emptyHistory(): PickerHistory {
  return {
    bags: {},
    jabCount: 0,
    jabPieces: {},
    jabTriples: [],
    roundId: null,
    roundTemplates: [],
    callCount: 0,
  };
}

function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const a = next[i]!;
    next[i] = next[j]!;
    next[j] = a;
  }
  return next;
}

function bagFor(history: PickerHistory, pool: string, ids: readonly string[], rng: Rng): PoolBag {
  const current = history.bags[pool];
  if (current && current.remaining.length) return current;
  const avoid = new Set((current?.last ?? []).slice(-LAST_AVOID));
  let remaining = shuffle(ids, rng);
  if (remaining.length > LAST_AVOID) {
    const firstOk = remaining.findIndex((id) => !avoid.has(id));
    if (firstOk > 0) {
      const swap = remaining[0]!;
      remaining[0] = remaining[firstOk]!;
      remaining[firstOk] = swap;
    }
  }
  return { remaining, last: current?.last ?? [] };
}

export function pickFromPool(
  history: PickerHistory,
  pool: string,
  rng: Rng = Math.random,
  ids: readonly string[] = poolIds(pool),
): { id: string | null; history: PickerHistory } {
  if (!ids.length) return { id: null, history };
  const bag = bagFor(history, pool, ids, rng);
  const id = bag.remaining[0] ?? null;
  if (!id) return { id: null, history };
  const nextBag: PoolBag = {
    remaining: bag.remaining.slice(1),
    last: [...bag.last, id].slice(-Math.max(LAST_AVOID, ids.length)),
  };
  return { id, history: { ...history, bags: { ...history.bags, [pool]: nextBag } } };
}

export function pickCallTemplate(
  history: PickerHistory,
  roundId: string,
  recipeIds: readonly string[],
  rng: Rng = Math.random,
): { id: string | null; history: PickerHistory } {
  const used = history.roundId === roundId ? history.roundTemplates : [];
  const available = recipeIds.filter((id) => !used.includes(id));
  const pool = available.length ? available : [...recipeIds];
  const pick = pool[Math.floor(rng() * pool.length)] ?? null;
  if (!pick) return { id: null, history };
  return {
    id: pick,
    history: {
      ...history,
      roundId,
      roundTemplates: history.roundId === roundId ? [...used, pick] : [pick],
      callCount: history.callCount + 1,
    },
  };
}

function jabReady(history: PickerHistory, id: string): boolean {
  const last = history.jabPieces[id];
  if (last == null) return true;
  return history.jabCount - last >= JAB_COOLDOWN;
}

export function pickJab(
  history: PickerHistory,
  topic: 'bad' | 'putt' | 'short' | 'decision',
  rng: Rng = Math.random,
  pools: { openers: readonly string[]; comparisons: readonly string[]; closers: readonly string[]; comparisonTopic: (id: string) => string } = {
    openers: poolIds('jab_opener'),
    comparisons: poolIds('jab_comparison'),
    closers: poolIds('jab_closer'),
    comparisonTopic: () => 'bad',
  },
): { ids: string[]; history: PickerHistory } {
  const openers = pools.openers.filter((id) => jabReady(history, id));
  const comparisons = pools.comparisons.filter((id) => {
    if (!jabReady(history, id)) return false;
    const tag = pools.comparisonTopic(id);
    return tag === topic || tag === 'bad' || topic === 'bad';
  });
  const closers = pools.closers.filter((id) => jabReady(history, id));
  const openerPool = openers.length ? openers : pools.openers;
  const comparisonPool = comparisons.length ? comparisons : pools.comparisons;
  const closerPool = closers.length ? closers : pools.closers;
  for (let attempt = 0; attempt < 24; attempt++) {
    const opener = openerPool[Math.floor(rng() * openerPool.length)];
    const comparison = comparisonPool[Math.floor(rng() * comparisonPool.length)];
    const closer = closerPool[Math.floor(rng() * closerPool.length)];
    if (!opener || !comparison || !closer) break;
    const triple = [opener, comparison, closer].join('|');
    if (history.jabTriples.includes(triple) && attempt < 23) continue;
    const jabCount = history.jabCount + 1;
    return {
      ids: [opener, comparison, closer],
      history: {
        ...history,
        jabCount,
        jabPieces: { ...history.jabPieces, [opener]: jabCount, [comparison]: jabCount, [closer]: jabCount },
        jabTriples: [...history.jabTriples, triple].slice(-400),
      },
    };
  }
  return { ids: [], history };
}

export function shouldAttachJab(history: PickerHistory, force: boolean): boolean {
  if (force) return true;
  return history.callCount > 0 && history.callCount % 3 === 0;
}

let cached: PickerHistory | null = null;

export function loadHistory(): PickerHistory {
  if (cached) return cached;
  try {
    const raw = historyStore.read();
    if (raw) {
      const parsed = JSON.parse(raw) as PickerHistory;
      if (parsed && typeof parsed === 'object' && parsed.bags) {
        cached = { ...emptyHistory(), ...parsed, bags: parsed.bags ?? {} };
        return cached;
      }
    }
  } catch {
    /* Start a fresh bag. */
  }
  cached = emptyHistory();
  return cached;
}

export function saveHistory(history: PickerHistory): void {
  cached = history;
  try {
    historyStore.write(JSON.stringify(history));
  } catch {
    /* Keep the in-memory bag. */
  }
}

export function resetHistoryForTests(): void {
  cached = null;
}
