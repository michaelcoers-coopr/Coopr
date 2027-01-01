import { describe, expect, it } from 'vitest';
import { roundRecap } from '../src/hole/recap';
import { reactionAllowed, scoreReaction } from '../src/speech/uncle-dan/reactions';
import { planReaction } from '../src/speech/uncle-dan/planner';
import { emptyHistory } from '../src/speech/uncle-dan/picker';

describe('score reactions wait for the hole score', () => {
  it('stays silent until a score is entered', () => {
    const blank = roundRecap([{ number: 1, par: 4, strokes: null }]);
    expect(scoreReaction(blank, 1)).toBeNull();
    expect(reactionAllowed(false, null)).toBe(false);
    expect(planReaction({ mode: 'full', scored: false, hole: 1, card: blank }, () => 0.2, emptyHistory()).plan).toBeNull();
    expect(planReaction({ mode: 'full', scored: true, hole: 1, card: blank }, () => 0.2, emptyHistory()).plan).toBeNull();
  });

  it('reacts only after the entered score, using that hole result', () => {
    const card = roundRecap([
      { number: 1, par: 4, strokes: 3 },
      { number: 2, par: 4, strokes: null },
    ]);
    expect(scoreReaction(card, 1)?.pool).toBe('birdie');
    expect(scoreReaction(card, 2)).toBeNull();
    const planned = planReaction({ mode: 'full', scored: true, hole: 1, card }, () => 0.2, emptyHistory());
    expect(planned.plan?.recipeId).toBe('birdie');
    expect(planned.plan?.clipIds.some((id) => id.startsWith('BIRDIE-'))).toBe(true);
  });

  it('does not invent a mid-hole reaction from a missing score', () => {
    const mid = roundRecap([
      { number: 1, par: 5, strokes: null },
      { number: 2, par: 4, strokes: 6 },
    ]);
    expect(scoreReaction(mid, 1)).toBeNull();
    expect(planReaction({ mode: 'full', scored: false, hole: 1, card: mid }).plan).toBeNull();
  });
});
