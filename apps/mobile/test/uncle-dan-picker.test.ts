import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { poolIds } from '../src/speech/uncle-dan/catalog';
import {
  emptyHistory,
  JAB_COOLDOWN,
  loadHistory,
  pickFromPool,
  pickJab,
  resetHistoryForTests,
  saveHistory,
} from '../src/speech/uncle-dan/picker';

function sequence(seed = 1) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

beforeEach(() => {
  const memory = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => {
        memory.set(key, value);
      },
    },
  });
  resetHistoryForTests();
});

afterEach(() => {
  resetHistoryForTests();
});

describe('Uncle Dan pool picker', () => {
  it('covers a pool before any line repeats', () => {
    const ids = poolIds('birdie');
    expect(ids.length).toBeGreaterThan(5);
    let history = emptyHistory();
    const seen: string[] = [];
    const rng = sequence(7);
    for (let i = 0; i < ids.length; i++) {
      const pick = pickFromPool(history, 'birdie', rng, ids);
      expect(pick.id).toBeTruthy();
      seen.push(pick.id!);
      history = pick.history;
    }
    expect(new Set(seen).size).toBe(ids.length);
    const again = pickFromPool(history, 'birdie', rng, ids);
    expect(ids).toContain(again.id);
  });

  it('does not reuse a jab piece inside the cooldown', () => {
    const openers = poolIds('jab_opener');
    const comparisons = poolIds('jab_comparison');
    const closers = poolIds('jab_closer');
    expect(openers.length).toBeGreaterThanOrEqual(JAB_COOLDOWN);
    let history = emptyHistory();
    const rng = sequence(11);
    const usedOpeners: string[] = [];
    for (let i = 0; i < JAB_COOLDOWN; i++) {
      const jab = pickJab(history, 'bad', rng, {
        openers,
        comparisons,
        closers,
        comparisonTopic: () => 'bad',
      });
      expect(jab.ids).toHaveLength(3);
      usedOpeners.push(jab.ids[0]!);
      history = jab.history;
    }
    expect(new Set(usedOpeners).size).toBe(JAB_COOLDOWN);
  });

  it('keeps picker history across a restart', () => {
    const ids = poolIds('par');
    let history = emptyHistory();
    const first = pickFromPool(history, 'par', sequence(3), ids);
    history = first.history;
    saveHistory(history);
    resetHistoryForTests();
    const restored = loadHistory();
    expect(restored.bags.par?.last).toContain(first.id);
    const second = pickFromPool(restored, 'par', sequence(3), ids);
    expect(second.id).not.toBe(first.id);
  });
});
