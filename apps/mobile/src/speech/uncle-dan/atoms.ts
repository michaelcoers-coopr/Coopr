import { hasClip } from './catalog';

function pad(n: number, width = 4): string {
  return String(n).padStart(width, '0');
}

function take(id: string): string | null {
  return hasClip(id) ? id : null;
}

export function yardsAtom(yards: number): string | null {
  const n = Math.round(yards);
  if (n < 1 || n > 550) return null;
  return take('ATOMYARDS-' + pad(n));
}

export function numberAtom(value: number): string | null {
  const n = Math.round(value);
  if (n < 0 || n > 60) return null;
  return take('ATOMNUMBER-' + pad(n + 1));
}

export function holeAtom(hole: number): string | null {
  const n = Math.round(hole);
  if (n < 1 || n > 18) return null;
  return take('ATOMHOLE-' + pad(n));
}

export function ordinalAtom(hole: number): string | null {
  const n = Math.round(hole);
  if (n < 1 || n > 18) return null;
  return take('ATOMORDINA-' + pad(n));
}

export function parAtom(par: number): string | null {
  if (par === 3) return take('ATOMPAR-0001');
  if (par === 4) return take('ATOMPAR-0002');
  if (par === 5) return take('ATOMPAR-0003');
  return null;
}

export function mphAtom(mph: number): string | null {
  const n = Math.round(mph);
  if (n < 1 || n > 40) return null;
  return take('ATOMMPH-' + pad(n));
}

export function feetAtom(feet: number): string | null {
  const n = Math.round(Math.abs(feet));
  if (n < 1 || n > 30) return null;
  return take('ATOMFEET-' + pad(n));
}

export function strokesAtom(strokes: number): string | null {
  const n = Math.round(strokes);
  if (n < 1 || n > 12) return null;
  return take('ATOMSTROKE-' + pad(n));
}

export function scoreNameAtom(strokes: number, par: number): string | null {
  if (strokes === 1) return take('ATOMSCOREN-0002');
  const delta = strokes - par;
  if (delta <= -3) return take('ATOMSCOREN-0003');
  if (delta === -2) return take('ATOMSCOREN-0004');
  if (delta === -1) return take('ATOMSCOREN-0005');
  if (delta === 0) return take('ATOMSCOREN-0006');
  if (delta === 1) return take('ATOMSCOREN-0007');
  if (delta === 2) return take('ATOMSCOREN-0008');
  if (delta === 3) return take('ATOMSCOREN-0009');
  if (strokes === 8) return take('ATOMSCOREN-0010');
  if (delta >= 4) return take('ATOMSCOREN-0012');
  return null;
}

export function scoreToParAtom(toPar: number): string | null {
  const n = Math.round(toPar);
  if (n === 0) return take('ATOMSCORET-0001');
  if (n >= -5 && n <= -1) return take('ATOMSCORET-' + pad(2 + Math.abs(n) - 1));
  if (n >= 1 && n <= 20) return take('ATOMSCORET-' + pad(6 + n));
  if (n === 25) return take('ATOMSCORET-0027');
  if (n === 30) return take('ATOMSCORET-0028');
  if (n === 35) return take('ATOMSCORET-0029');
  if (n >= 40) return take('ATOMSCORET-0030');
  return null;
}

export function longerShorterAtom(playsLike: number, raw: number): string | null {
  if (playsLike > raw) return take('ATOMLONGER-0001');
  if (playsLike < raw) return take('ATOMLONGER-0002');
  return null;
}

export function windAtom(headwindMph: number | null, windMph: number | null): string | null {
  if (windMph != null && windMph < 1) return take('ATOMWIND-0011');
  if (headwindMph == null || !Number.isFinite(headwindMph)) return null;
  if (headwindMph >= 1) return take('ATOMWIND-0002');
  if (headwindMph <= -1) return take('ATOMWIND-0007');
  return take('ATOMWIND-0012');
}

export function elevationAtom(feet: number): string | null {
  if (feet >= 3) return take('ATOMELEVAT-0001');
  if (feet <= -3) return take('ATOMELEVAT-0002');
  return take('ATOMELEVAT-0003');
}

const HAZARD_ATOMS: Record<string, string> = {
  water: 'ATOMHAZARD-0002',
  pond: 'ATOMHAZARD-0003',
  lake: 'ATOMHAZARD-0004',
  creek: 'ATOMHAZARD-0005',
  river: 'ATOMHAZARD-0006',
  hazard: 'ATOMHAZARD-0007',
  bunker: 'ATOMHAZARD-0008',
  sand: 'ATOMHAZARD-0010',
  trees: 'ATOMHAZARD-0016',
  woods: 'ATOMHAZARD-0017',
  road: 'ATOMHAZARD-0020',
  ob: 'ATOMHAZARD-0014',
  out: 'ATOMHAZARD-0014',
};

export function hazardAtom(kind: string | null | undefined): string | null {
  if (!kind) return null;
  const key = kind.toLowerCase();
  for (const [name, id] of Object.entries(HAZARD_ATOMS)) {
    if (key.includes(name)) return take(id);
  }
  return take('ATOMHAZARD-0007');
}

export function sideAtom(side: string | null | undefined): string | null {
  if (!side) return null;
  const key = side.toLowerCase();
  if (key.includes('left')) return take('ATOMSIDE-0001');
  if (key.includes('right')) return take('ATOMSIDE-0002');
  if (key.includes('front') || key.includes('cross')) return take('ATOMSIDE-0003');
  if (key.includes('back') || key.includes('long')) return take('ATOMSIDE-0006');
  return null;
}
