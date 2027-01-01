import { CONFIDENCE_BANDS, type ConfidenceBand } from '@coopr/domain';
import type { DistanceProfile } from './profile';

export type ClubNumber = {
  yards: number;
  metric: 'carry' | 'total';
  source: 'measured' | 'estimated' | 'entered';
};
export type BagNumber = ClubNumber & {
  clubId: string;
  label: string;
  /** Display only. An inverted gap never changes a reading or its source. */
  reviewConfidence?: ConfidenceBand;
  reviewNote?: string;
};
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

// Compare adjacent clubs in a known sequence, independent of entry order.
// Loft and club families can overlap, so don't guess the order of a hybrid versus an iron.
function series(label: string) {
  const name = label.toLowerCase().split(' · ')[0]!.replace(/[\s-]/g, '');
  if (name === 'driver') return { family: 'w', rank: 1 };
  const numbered = /^(\d+)(i(?:ron)?|w(?:ood)?|h(?:ybrid)?)$/.exec(name);
  if (numbered) return { family: numbered[2]![0]!, rank: Number(numbered[1]) };
  const wedge = ['pw', 'gw', 'sw', 'lw'].indexOf(name);
  if (wedge >= 0) return { family: 'i', rank: 10 + wedge };
  const loft = /(?:^|\D)([4-6]\d)°$/.exec(name);
  return loft ? { family: 'loft', rank: Number(loft[1]) } : null;
}

// Unknown swing length is usable for ordinary planning only. Never loosen forced-carry evidence.
export function bagNumbers(
  clubs: readonly Club[],
  profiles: readonly DistanceProfile[],
  edits: Record<string, ClubNumber> = {},
) {
  const confidence = new Map<string, ConfidenceBand>();
  const numbers = clubs.flatMap<BagNumber>((c) => {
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
    if (p && number.source === 'measured') confidence.set(c.id, p.confidence);
    return [{ clubId: c.id, label: c.label.split(' · ')[0]!, ...number }];
  });
  const byId = new Map(numbers.map((n) => [n.clubId, n]));
  const lineup = clubs.flatMap((club) => {
    const order = series(club.label);
    return order && club.slot === 'in_play' ? [{ ...order, number: byId.get(club.id) }] : [];
  }).sort((a, b) => a.rank - b.rank);
  for (const { family, rank, number } of lineup) {
    if (!number) continue;
    const longer = lineup.filter((c) => c.family === family && c.rank < rank).at(-1);
    const previous = longer?.number;
    if (!previous || previous.metric !== number.metric || number.yards <= previous.yards) continue;
    number.reviewNote = `Your ${number.label} reads longer than your ${previous.label}. Either number could be off.`;
    const band = confidence.get(number.clubId);
    number.reviewConfidence = band
      ? CONFIDENCE_BANDS[Math.max(0, CONFIDENCE_BANDS.indexOf(band) - 1)]!
      : 'insufficient';
  }
  return numbers;
}

/** A club up to 3 yards short still counts as getting to the number. */
export const STOCK_SHORT_ALLOWANCE_YARDS = 3;
/** A club more than 15 yards past the target is too long to prefer for reach. */
export const STOCK_LONG_ALLOWANCE_YARDS = 15;
/** Keep the -3 and +15 limits inclusive when subtraction leaves a tiny remainder. */
const STOCK_GAP_TOLERANCE_YARDS = 1e-9;
/** Past this many yards, say how far long and to ease off a little. */
const STOCK_EASE_OFF_YARDS = 5;

function usableClub(number: BagNumber) {
  return Number.isFinite(number.yards) && number.yards > 0;
}

function stockGap(clubYards: number, targetYards: number) {
  return clubYards - targetYards;
}

function clubReaches(clubYards: number, targetYards: number) {
  const gap = stockGap(clubYards, targetYards);
  return (
    gap >= -STOCK_SHORT_ALLOWANCE_YARDS - STOCK_GAP_TOLERANCE_YARDS &&
    gap <= STOCK_LONG_ALLOWANCE_YARDS + STOCK_GAP_TOLERANCE_YARDS
  );
}

function compareStock(a: BagNumber, b: BagNumber, yards: number) {
  return (
    Math.abs(a.yards - yards) - Math.abs(b.yards - yards) ||
    Number(b.metric === 'carry') - Number(a.metric === 'carry') ||
    b.yards - a.yards ||
    a.clubId.localeCompare(b.clubId) ||
    a.label.localeCompare(b.label)
  );
}

/** Ordinary club pick: take a club that gets there unless every such club is too long. */
export function chooseStockClub(numbers: readonly BagNumber[], yards: number) {
  const usable = numbers.filter(usableClub);
  if (!usable.length) return null;
  const reaching = usable.filter((n) => clubReaches(n.yards, yards));
  const pool = reaching.length ? reaching : usable;
  return [...pool].sort((a, b) => compareStock(a, b, yards))[0] ?? null;
}

export function stockCall(numbers: readonly BagNumber[], yards: number, fromTee: boolean) {
  if (!Number.isFinite(yards) || yards <= 0 || yards > 1000) return null;
  const usable = numbers.filter(usableClub);
  const best = chooseStockClub(usable, yards);
  if (!best) return null;
  const long = yards - best.yards > 16,
    short = best.yards - yards > 16;
  const aim = long ? 'Wide fairway' : short ? 'Soft shot' : 'Green center';
  const basis = best.source + ' ' + best.metric +
    (best.reviewConfidence ? ' · ' + best.reviewConfidence + ' confidence' : '');
  const closestAbs = Math.min(...usable.map((n) => Math.abs(n.yards - yards)));
  const isClosest = Math.abs(best.yards - yards) === closestAbs;
  const shortBy = yards - best.yards;
  const pastBy = best.yards - yards;
  const roundedShort = Math.round(shortBy);
  const roundedPast = Math.round(pastBy);
  const reason = long
    ? 'About ' + Math.round(shortBy) + ' yd left on line.'
    : roundedShort > 0
      ? 'About ' + roundedShort + ' yd short.'
      : short
        ? 'Take some off.'
        : isClosest
          ? 'Closest to your yardage.'
          : pastBy > STOCK_EASE_OFF_YARDS
            ? 'Gets you there, about ' + roundedPast + ' yd long. Ease off a little.'
            : 'Gets you there.';
  return { ...best, aim, basis, reason, fromTee };
}
