import { describe, expect, it } from 'vitest';
import { correctGross, grossBoard } from '../src/games/gross-board';
import { blankPlayer, buildSave, emptyStake, rowsFromHole, tapGross } from '../src/games/present';

function round(...scores: (number | null | 'PU')[]) {
  const save = buildSave({
    id: 'round-test', ownerId: '0', kinds: ['stableford'], stakes: { stableford: emptyStake() },
    grossOnly: true, siOk: true, players: scores.map((_, i) => ({ ...blankPlayer(String(i)), name: 'Player ' + i, scratch: true })),
    card: Array.from({ length: 18 }, (_, i) => ({ par: 4, strokeIndex: i + 1 })),
  })!;
  save.holes[4]!.scores = save.players.map(({ id }, i) => {
    const value = scores[i];
    return { playerId: id, pickup: value === 'PU', gross: typeof value === 'number' ? value : null };
  });
  return save;
}

describe('local gross board', () => {
  it('does not rank unplayed holes or count drafts', () => {
    const board = grossBoard(round(null, null));
    expect(board.logged).toBe(0);
    expect(board.players.map(row => row.rank)).toEqual([null, null]);
  });
  it('handles nonsequential holes, ties, and pick-ups without credit for a zero', () => {
    const save = round(5, 4, 4, 'PU');
    save.holes[7]!.scores = save.players.map(({ id }) => ({ playerId: id, pickup: false, gross: 3 }));
    const board = grossBoard(save);
    expect(board.logged).toBe(2);
    expect(board.players.map(row => [row.rank, row.delta, row.completed])).toEqual([
      [1, -1, 2], [1, -1, 2], [3, 0, 2], [null, null, 1],
    ]);
  });
  it('withholds rank for missing scores or par', () => {
    const save = round(5, null, 4);
    expect(grossBoard(save).players.map(row => row.rank)).toEqual([1, 2, null]);
    save.holes[4]!.par = 0;
    expect(grossBoard(save).players.map(row => row.rank)).toEqual([null, null, null]);
  });
  it('corrects a tie, keeps side marks, and preserves other hole drafts across the edit', () => {
    const save = round(4, 4);
    save.holes[4]!.press = true;
    const playerId = save.players[1]!.id;
    const draft = tapGross(rowsFromHole(save, 6), playerId, 6);
    const result = correctGross(save, { playerId, hole: 5, before: 4, after: 3 }, 6, draft)!;
    expect(result.rows).toBe(draft);
    expect(result.save.holes[4]!.press).toBe(true);
    expect(grossBoard(JSON.parse(JSON.stringify(result.save))).players[0]).toMatchObject({ id: playerId, gross: 3, rank: 1 });
    expect(grossBoard(save).players.map(row => row.rank)).toEqual([1, 1]);
  });
  it('protects unsaved scores on the same hole and rejects stale or invalid edits', () => {
    const save = round(4, 'PU');
    const draft = tapGross(rowsFromHole(save, 5), save.players[0]!.id, 6);
    const edit = { playerId: save.players[1]!.id, hole: 5, before: 'PU', after: 4 } as const;
    const result = correctGross(save, edit, 5, draft)!;
    expect(result.rows.map(row => row.gross)).toEqual([6, 4]);
    expect(grossBoard(result.save).players.map(row => row.gross)).toEqual([4, 4]);
    expect(correctGross(result.save, edit, 5, result.rows)).toBeNull();
    expect(correctGross(save, { ...edit, playerId: save.players[0]!.id, before: 4, after: 5 }, 5, draft)).toBeNull();
    for (const after of [0, 16, 3.5, null]) expect(correctGross(save, { ...edit, after }, 5, draft)).toBeNull();
  });
});
