import type { DistanceProfile } from './profile';

export type ClubNumber = {
  yards: number;
  metric: 'carry' | 'total';
  source: 'measured' | 'estimated' | 'entered';
};
export type BagNumber = ClubNumber & { clubId: string; label: string };
type Club = { id: string; label: string; slot: string };
export const ranges = ['Under 200', '200–230', '230–260', '260+', 'No idea'] as const;
const starter = [
  'Driver',
  '3 wood',
  '5 wood',
  '4 hybrid',
  '5 iron',
  '6 iron',
  '7 iron',
  '8 iron',
  '9 iron',
  'PW',
  'GW',
  'SW',
  'LW',
  'Putter',
];
// A broad range sets a starting TOTAL. These guesses never enter the shot history.
export function starterBag(index: number) {
  const baseline = [180, 215, 245, 275, 210][index] ?? 210;
  const factors = [1, 0.91, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.49, 0.43, 0.36, 0.29];
  const numbers: Record<string, ClubNumber> = {};
  const clubs = starter.map((label, i) => {
    const id = 'starter-' + i;
    if (factors[i])
      numbers[id] = { yards: Math.round((baseline * factors[i]!) / 5) * 5, metric: 'total', source: 'estimated' };
    return { id, label, slot: 'in_play' as const, note: null };
  });
  return { clubs, numbers };
}

// Unknown swing length is usable for ordinary planning only. Never loosen forced-carry evidence.
export function bagNumbers(
  clubs: readonly Club[],
  profiles: readonly DistanceProfile[],
  edits: Record<string, ClubNumber> = {},
) {
  return clubs.flatMap<BagNumber>((c) => {
    const eligible = profiles
      .filter(
        (p) =>
          p.clubId === c.id &&
          !p.reported &&
          !p.blended &&
          p.stockYards > 0 &&
          p.measured?.observationIds?.length === p.sampleSize &&
          p.sampleSize > 0 &&
          new Set(p.measured.observationIds).size === p.sampleSize &&
          p.measured.observationIds.every((id) => id.trim()),
      )
      .sort((a, b) => Number(b.metric === 'carry') - Number(a.metric === 'carry') || b.sampleSize - a.sampleSize);
    const p = eligible[0],
      edit = edits[c.id];
    const number =
      edit?.source === 'entered'
        ? edit
        : p
          ? { metric: p.metric, yards: Math.round(p.stockYards), source: 'measured' as const }
          : edit;
    if (!number || !(number.yards > 0)) return [];
    return [{ clubId: c.id, label: c.label.split(' · ')[0]!, ...number }];
  });
}

export function stockCall(numbers: readonly BagNumber[], yards: number, fromTee: boolean) {
  if (!Number.isFinite(yards) || yards <= 0 || yards > 1000) return null;
  const best = [...numbers].sort(
    (a, b) =>
      Math.abs(a.yards - yards) - Math.abs(b.yards - yards) ||
      Number(b.metric === 'carry') - Number(a.metric === 'carry'),
  )[0];
  if (!best) return null;
  const long = yards - best.yards > 16,
    short = best.yards - yards > 16;
  const aim = long ? 'Wide fairway' : short ? 'Soft shot' : 'Green center';
  const basis = best.source + ' ' + best.metric;
  const reason = long
    ? 'About ' + Math.round(yards - best.yards) + ' yd left on line.'
    : short
      ? 'Take some off.'
      : 'Closest to your yardage.';
  return { ...best, aim, basis, reason, fromTee };
}
