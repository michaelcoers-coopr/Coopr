import type { FoursomeSave } from '@coopr/games';
import type { EntryRow } from './present';

export type GrossMark = number | 'PU';

function validGross(gross: number | null | undefined): gross is number {
  return gross != null && Number.isInteger(gross) && gross >= 1 && gross <= 15;
}

/** All players are compared over the same logged holes, even when entered out of order. */
export function grossBoard(save: FoursomeSave) {
  const logged = save.holes.filter(hole => hole.scores.some(score => score.pickup || score.gross != null));
  const parKnown = logged.every(hole => Number.isInteger(hole.par) && hole.par > 0);
  const par = logged.reduce((sum, hole) => sum + hole.par, 0);
  const players = save.players.map(({ id, name }) => {
    const cells = logged.map(hole => {
      const score = hole.scores.find(item => item.playerId === id);
      const mark: GrossMark | null = score?.pickup ? 'PU' : validGross(score?.gross) ? score.gross : null;
      return { hole: hole.number, mark };
    });
    const strokes = cells.flatMap(cell => typeof cell.mark === 'number' ? [cell.mark] : []);
    const gross = strokes.reduce((sum, value) => sum + value, 0);
    const complete = logged.length > 0 && strokes.length === logged.length;
    const delta = complete && parKnown ? gross - par : null;
    return { id, name, cells, gross, completed: strokes.length, delta };
  });
  const ranked = players.map(player => ({
    ...player,
    rank: player.delta == null ? null : 1 + players.filter(other => other.delta != null && other.gross < player.gross).length,
  })).sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity));
  return { logged: logged.length, parKnown, players: ranked };
}

export interface Correction {
  playerId: string
  hole: number
  before: GrossMark | null
  after: GrossMark | null
}

/** A correction never commits a draft or changes any of the side-game marks. */
export function correctGross(save: FoursomeSave, edit: Correction, openHole: number, draft: EntryRow[]) {
  const { playerId, hole, before, after } = edit;
  if (save.finishedOn || after === before || (after !== 'PU' && !validGross(after))) return null;
  const player = grossBoard(save).players.find(row => row.id === playerId);
  if (player?.cells.find(cell => cell.hole === hole)?.mark !== before) return null;
  if (hole === openHole) {
    const row = draft.find(item => item.playerId === playerId);
    if (!row || row.amber || row.question || (row.pickup ? 'PU' : row.gross) !== before) return null;
  }
  const changed = { playerId, gross: after === 'PU' ? null : after, pickup: after === 'PU' };
  const holes = save.holes.map(item => {
    if (item.number !== hole) return item;
    const scores = item.scores.some(score => score.playerId === playerId)
      ? item.scores.map(score => score.playerId === playerId ? changed : score)
      : [...item.scores, changed];
    return { ...item, scores };
  });
  const rows = hole !== openHole ? draft : draft.map(row =>
    row.playerId === playerId ? { ...row, ...changed, confirmed: true } : row,
  );
  return { save: { ...save, holes }, rows };
}
