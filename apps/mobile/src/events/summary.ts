export interface RecapHole {
  par: number | null;
  strokes: number | null;
  putts: number | null;
  fairway: string | null;
  gir: boolean | null;
}

function versus(diff: number): string {
  if (diff === 0) return 'E';
  return diff > 0 ? `+${diff}` : String(diff);
}

export function recapSummary(holes: readonly RecapHole[]) {
  let gross = 0;
  let parSum = 0;
  let scored = 0;
  let puttSum = 0;
  let puttHoles = 0;
  let fairwayHits = 0;
  let fairwayHoles = 0;
  let girHits = 0;
  let girHoles = 0;
  const front = { strokes: 0, par: 0, scored: 0 };
  const back = { strokes: 0, par: 0, scored: 0 };
  holes.forEach((hole, index) => {
    const par = hole.par;
    if (hole.strokes == null || par == null) return;
    scored += 1;
    gross += hole.strokes;
    parSum += par;
    const side = index < 9 ? front : back;
    side.strokes += hole.strokes;
    side.par += par;
    side.scored += 1;
    if (hole.putts != null) {
      puttSum += hole.putts;
      puttHoles += 1;
    }
    if (par >= 4 && hole.fairway != null) {
      fairwayHoles += 1;
      if (hole.fairway === 'hit') fairwayHits += 1;
    }
    if (hole.gir != null) {
      girHoles += 1;
      if (hole.gir === true) girHits += 1;
    }
  });
  const headline = scored === 0 ? 'No score saved' : `Gross ${gross} · ${versus(gross - parSum)}`;
  const parts: string[] = [];
  if (front.scored) parts.push(`Front ${front.strokes} (${versus(front.strokes - front.par)})`);
  if (back.scored) parts.push(`Back ${back.strokes} (${versus(back.strokes - back.par)})`);
  const nines = parts.join(' · ');
  return {
    headline,
    nines,
    putts: puttHoles > 0 ? `Putts ${puttSum}` : null,
    fairways: fairwayHoles > 0 ? `Fairways ${fairwayHits} of ${fairwayHoles}` : null,
    greens: girHoles > 0 ? `Greens ${girHits} of ${girHoles}` : null,
    scored,
  };
}
export function thruHud(strokes: readonly (number | null)[], pars: readonly (number | null)[]): string | null {
  let count = 0;
  let diff = 0;
  for (let index = 0; index < strokes.length; index += 1) {
    const score = strokes[index];
    const par = pars[index];
    if (score == null || par == null) continue;
    count += 1;
    diff += score - par;
  }
  if (count === 0) return null;
  const versus = diff === 0 ? 'E' : diff > 0 ? `+${diff}` : String(diff);
  return `Thru ${count} · ${versus}`;
}
