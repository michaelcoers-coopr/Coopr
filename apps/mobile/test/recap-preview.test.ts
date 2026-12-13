import { describe, expect, it } from 'vitest';
import { blankPlayer, buildSave, emptyStake, liveScore, recapFor } from '../src/games/present';
import { recapPreview, shareFailure } from '../src/games/recap-preview';
import { recapCardLines } from '../src/games/recap-bitmap';

function fixture(count: number, tie = false) {
  const players = ['Ann', 'Anna', 'Chris', 'Morgan'].slice(0, count).map((name, index) =>
    ({ ...blankPlayer('id-' + index), name, handicapText: '8' }));
  const save = buildSave({
    id: 'test', players, ownerId: players[0]!.id, kinds: ['skins'],
    stakes: { skins: { ...emptyStake(), amount: '1' } }, grossOnly: true, siOk: true,
    card: Array.from({ length: 18 }, (_, index) => ({ par: 5, strokeIndex: index + 1 })),
  })!;
  save.holes[0]!.scores = save.players.map((player, index) => ({
    playerId: player.id, gross: !tie && index === 0 ? 4 : 5, pickup: false,
  }));
  return save;
}

describe('local recap privacy', () => {
  it.each([2, 3, 4])('rebuilds the text and card from numbered players for %i golfers', count => {
    const report = fixture(count);
    const before = JSON.stringify(report);
    const anonymous = recapPreview(report);
    const image = recapCardLines(anonymous.save, anonymous.score, { nets: true, handicaps: true }).join('\n');
    for (const output of [anonymous.text, image]) {
      expect(output).not.toMatch(/Ann|Chris|Morgan|High Cedars|id-/);
      expect(output).toContain('Player 2 owes Player 1');
      expect(output).toContain('Player ' + count);
    }
    expect(anonymous.text).toContain('Player 1 made 1 birdie');
    expect(anonymous.score.nets).toEqual(liveScore(report).nets);
    const named = recapPreview(report, true);
    expect(named.text).toBe(recapFor(report));
    expect(named.text).toContain('Anna owes Ann');
    expect(recapPreview(report, false).text).toBe(anonymous.text);
    expect(JSON.stringify(report)).toBe(before);
  });

  it('preserves tied scores and leaves the roster intact', () => {
    const report = fixture(4, true);
    const { save, score, text } = recapPreview(report);
    expect(score.nets).toEqual([0, 0, 0, 0]);
    expect(score.settle).toEqual([]);
    expect(text).not.toMatch(/Ann|Chris|Morgan/);
    expect(save.players.map(p => p.id)).toEqual(report.players.map(p => p.id));
  });

  it('separates dismissal from failure and keeps private error text offscreen', () => {
    expect(shareFailure({ name: 'AbortError' }, false)).toBe('Sharing canceled.');
    expect(shareFailure(new Error('Ann'), true)).toMatch(/Try sharing the text/);
    expect(shareFailure(new Error('Ann'), false)).toMatch(/copy it/);
    expect(shareFailure(new Error('Ann'), false)).not.toContain('Ann');
  });
});
