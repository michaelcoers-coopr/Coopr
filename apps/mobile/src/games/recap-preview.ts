import { recapText, scoreFoursome, type FoursomeSave } from '@coopr/games';

/** Rebuild winners, settlement lines and highlights from the display roster.
 * Only the resulting text or rendered image leaves the screen, never the save.
 */
export function recapPreview(report: FoursomeSave, includeNames = false) {
  const save = includeNames ? report : {
    ...report,
    players: report.players.map((player, index) => ({ ...player, name: `Player ${index + 1}` })),
  };
  const score = scoreFoursome(save);
  return { save, score, text: recapText(save, score) };
}

export function shareFailure(error: unknown, image: boolean): string {
  if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') {
    return 'Sharing canceled.';
  }
  return image
    ? 'Could not save or share the image. Try sharing the text below.'
    : 'Sharing unavailable. Select the recap text above to copy it.';
}
