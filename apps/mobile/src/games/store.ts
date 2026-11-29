import { ownerRound, type FoursomeSave } from '@coopr/games';
import { readDevice, updateDevice } from '../device-store';
import { finishFoursome } from '../device/snapshot';
import { holesPlayed, localPlayedOn } from './present';

export function readOpenFoursome(): FoursomeSave | null {
  return readDevice().foursome;
}

export function readFoursomeHistory(): FoursomeSave[] {
  return readDevice().foursomeHistory;
}

export function writeOpenFoursome(save: FoursomeSave | null): void {
  updateDevice((snap) => ({ ...snap, foursome: save }));
}

/**
 * Appends the game to history and clears it.
 * The map round is the one scorecard. Pass recordRound false so this does not save a second round.
 */
export function finishOpenFoursome(
  save: FoursomeSave,
  yards: Array<number | null> = [],
  opts?: { courseName?: string; recordRound?: boolean },
): void {
  if (holesPlayed(save) === 0) return;
  const courseName = opts?.courseName ?? save.courseName;
  const finished: FoursomeSave = { ...save, finishedOn: localPlayedOn(), courseName };
  const owner = opts?.recordRound === false ? null : ownerRound(finished, { yards, courseName, playedOn: finished.finishedOn ?? undefined });
  updateDevice((snap) => finishFoursome(snap, finished, owner));
}
