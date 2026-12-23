import { toParLabel, type Recap } from './recap';

export function liveScoreSummary(card: Recap) {
  const { scored, rows, gross, toPar } = card;
  const relative = toPar == null ? '' : toPar === 0 ? 'even par' :
    `${Math.abs(toPar)} ${toPar > 0 ? 'over' : 'under'} par`;
  return {
    scored: `${scored}/${rows.length}`,
    gross: gross == null ? '—' : String(gross),
    relative: toPar == null ? '—' : toParLabel(toPar),
    spoken: gross == null ? `No scores yet, ${rows.length} holes` :
      `${scored} of ${rows.length} holes scored, gross ${gross}, ${relative}`,
  };
}

// Leave room for both sheet edges and a 4-point gutter between touch targets.
export function holeCellWidth(width: number, scale: number) {
  const available = width - 24;
  const minimum = Math.max(56, Math.ceil(48 * scale));
  const columns = Math.min(6, Math.max(1, Math.floor((available + 4) / (minimum + 4))));
  return Math.floor((available + 4) / columns) - 4;
}
