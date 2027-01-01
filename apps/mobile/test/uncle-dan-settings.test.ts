import { describe, expect, it } from 'vitest';
import { emptySnapshot, parseSnapshot, serializeSnapshot } from '../src/device/snapshot';
import { golfCallsOn, parseCaddieTalk, reactionsOn, roastsOn } from '../src/speech/uncle-dan/talk-mode';
import { planCall, planReaction } from '../src/speech/uncle-dan/planner';
import { emptyHistory } from '../src/speech/uncle-dan/picker';
import { roundRecap } from '../src/hole/recap';

const facts = {
  roundId: 'round-1',
  hole: 1,
  par: 4,
  yards: 156,
  clubLabel: '7 iron',
  clubYards: 155,
  atTee: true,
};

describe('Uncle Dan talk settings', () => {
  it('defaults to Full and persists Calls only and Off', () => {
    expect(emptySnapshot().settings.caddieTalk).toBe('full');
    expect(parseCaddieTalk(undefined)).toBe('full');
    const calls = parseSnapshot(serializeSnapshot({ ...emptySnapshot(), settings: { ...emptySnapshot().settings, caddieTalk: 'calls' } }));
    const off = parseSnapshot(serializeSnapshot({ ...emptySnapshot(), settings: { ...emptySnapshot().settings, caddieTalk: 'off' } }));
    expect(calls.settings.caddieTalk).toBe('calls');
    expect(off.settings.caddieTalk).toBe('off');
  });

  it('gates golf calls, roasts, and reactions by mode', () => {
    expect(golfCallsOn('full')).toBe(true);
    expect(roastsOn('full')).toBe(true);
    expect(reactionsOn('full')).toBe(true);
    expect(golfCallsOn('calls')).toBe(true);
    expect(roastsOn('calls')).toBe(false);
    expect(reactionsOn('calls')).toBe(false);
    expect(golfCallsOn('off')).toBe(false);
    expect(roastsOn('off')).toBe(false);

    const off = planCall(facts, 'off', '156 yards. 7 iron.', () => 0.2, emptyHistory());
    expect(off.plan).toBeNull();

    const calls = planCall(facts, 'calls', '156 yards. 7 iron.', () => 0.2, emptyHistory());
    expect(calls.plan?.clipIds.length).toBeGreaterThan(0);
    expect(calls.plan?.clipIds.some((id) => id.startsWith('JAB'))).toBe(false);

    const full = planCall({ ...facts, hole: 4 }, 'full', '156 yards. 7 iron.', () => 0.99, {
      ...emptyHistory(),
      callCount: 2,
    });
    expect(full.plan?.clipIds.length).toBeGreaterThan(0);
    expect(full.plan?.clipIds.some((id) => id.startsWith('JAB'))).toBe(false);
  });

  it('does not plan a reaction in Calls only or Off', () => {
    const card = roundRecap([{ number: 1, par: 4, strokes: 3 }]);
    expect(planReaction({ mode: 'calls', scored: true, hole: 1, card }, () => 0.1, emptyHistory()).plan).toBeNull();
    expect(planReaction({ mode: 'off', scored: true, hole: 1, card }, () => 0.1, emptyHistory()).plan).toBeNull();
    expect(planReaction({ mode: 'full', scored: true, hole: 1, card }, () => 0.1, emptyHistory()).plan?.clipIds.length).toBeGreaterThan(0);
  });
});
