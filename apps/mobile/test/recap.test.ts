import { describe, expect, it } from 'vitest';
import { roundRecap, toParLabel } from '../src/hole/recap';

describe('end of round', () => {
  it('adds only the holes that were scored', () => {
    const recap = roundRecap([
      { number: 1, par: 4, strokes: 5 },
      { number: 2, par: 3, strokes: null },
      { number: 3, par: 5, strokes: 5 },
    ]);
    expect(recap.gross).toBe(10);
    expect(recap.toPar).toBe(1);
    expect(recap.scored).toBe(2);
    expect(recap.rows[1]?.strokes).toBeNull();
    expect(toParLabel(0)).toBe('E');
    expect(roundRecap([{ number: 1, par: 4, strokes: null }]).gross).toBeNull();
  });
});
