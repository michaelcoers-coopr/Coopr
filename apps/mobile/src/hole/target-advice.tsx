import { useEffect, useMemo } from 'react';
import { Text, View } from 'react-native';
import { planningCarry } from '@coopr/engine';
import { useLocalStore } from '../local-store';
import { useActiveAdvicePolicy } from '../round-policy';

type Band = { carry: number; low: number; high: number };
export function TargetAdvice({
  yards,
  hazardous,
  onProfile,
}: {
  yards: number;
  hazardous: boolean;
  onProfile: (p: Band | null) => void;
}) {
  const { profiles, clubs } = useLocalStore();
  const policy = useActiveAdvicePolicy();
  const pick = planningCarry(
    { profiles, policy, candidateClubIds: clubs.filter((c) => c.slot === 'in_play').map((c) => c.id) },
    yards,
    hazardous,
  );
  const low = pick?.band?.low,
    high = pick?.band?.high,
    carry = pick?.carry;
  const band = useMemo(
    () => (low != null && high != null && carry != null ? { low, high, carry } : null),
    [low, high, carry],
  );
  useEffect(() => onProfile(band), [band, onProfile]);
  return (
    <View style={{ paddingHorizontal: 12, paddingVertical: 3 }}>
      <Text style={{ textAlign: 'center', fontWeight: '800', fontSize: 15, color: '#C3F65A' }} numberOfLines={1}>
        {pick
          ? pick.label + ' · ' + Math.round(pick.carry) + ' yd carry'
          : hazardous
            ? 'Check the hazard before choosing a club'
            : yards <= 40
              ? 'Check your wedge distances'
              : 'No measured carry within 15 yd'}
      </Text>
      <Text style={{ color: 'white', textAlign: 'center', fontSize: 12 }}>
        {pick
          ? 'Tentative · ' +
            pick.count +
            ' ' +
            pick.environment +
            ' ' +
            (pick.count === 1 ? 'shot' : 'shots') +
            ' · Unadjusted'
          : hazardous
            ? 'Confirm the required carry from your ball.'
            : 'Check in-play clubs and carries in Bag.'}
      </Text>
    </View>
  );
}
