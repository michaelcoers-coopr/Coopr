import { assessAim, mix, yardsBetween, type ShotMap, type XY } from '@coopr/course';
import { adviceMode, planningCarry, type DistanceProfile, type RoundAdvicePolicy } from '@coopr/engine';

export type PlannerBag = {
  profiles: readonly DistanceProfile[];
  candidateClubIds: string[];
  policy: RoundAdvicePolicy;
};
type Pick = NonNullable<ReturnType<typeof planningCarry>>;
export type CarryChoice = { profile: DistanceProfile; pick: Pick; target: XY; leave: number };

// First intersection of the mapped route with a circle around the modeled tee.
// On doglegs a club's straight carry is shorter than the distance walked.
export function landingPoint(line: XY[], carry: number): XY | null {
  if (!Number.isFinite(carry) || Math.round(carry) <= 40 || line.length < 2) return null;
  const tee = line[0]!;
  if (carry > yardsBetween(tee, line[line.length - 1]!)) return null;
  for (let i = 1; i < line.length; i++) {
    const end = line[i]!;
    if (yardsBetween(tee, end) < carry) continue;
    let lo = line[i - 1]!,
      hi = end;
    for (let j = 0; j < 21; j++) {
      const mid = mix(lo, hi, 0.5);
      if (yardsBetween(tee, mid) < carry) lo = mid;
      else hi = mid;
    }
    return hi;
  }
  return null;
}

export function targetFit(carry: number, yards: number) {
  const gap = Math.round(carry) - Math.round(yards);
  if (!gap) return 'On target';
  return Math.abs(gap) + ' yd ' + (gap > 0 ? 'long' : 'short');
}

function hazardAtLongEnd(map: ShotMap, target: XY, pick: Pick) {
  const d = yardsBetween(map.start, target);
  const high = Math.max(pick.carry, pick.band?.high ?? 0);
  return d > 0 && high > d && assessAim(map, mix(map.start, target, high / d)).some((row) => row.caution);
}

export function compareCarries(bag: PlannerBag, map: ShotMap) {
  const options: CarryChoice[] = [];
  if (adviceMode(bag.policy) !== 'practice') return options;
  for (const profile of bag.profiles) {
    const pick = planningCarry({ ...bag, profiles: [profile] }, profile.stockYards, false);
    if (!pick) continue;
    const target = landingPoint(map.line, pick.carry);
    if (!target || assessAim(map, target).some((row) => row.caution) || hazardAtLongEnd(map, target, pick))
      continue;
    options.push({ profile, pick, target, leave: Math.round(yardsBetween(target, map.center)) });
  }
  return options;
}

export function resolveTarget(
  bag: PlannerBag,
  map: ShotMap,
  target: XY,
  hazardous: boolean,
  chosen?: CarryChoice,
) {
  const yards = Math.round(yardsBetween(map.start, target));
  // Only the exact target created by the user's selection may pin an individual profile.
  const selected = chosen?.target === target && bag.profiles.includes(chosen.profile) ? chosen.profile : null;
  const pick = planningCarry(selected ? { ...bag, profiles: [selected] } : bag, yards, hazardous);
  if (pick && hazardAtLongEnd(map, target, pick)) return { pick: null, spreadWarning: true };
  return { pick, spreadWarning: false };
}
