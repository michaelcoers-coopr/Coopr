import { useLayoutEffect, useMemo, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { adviceMode } from '@coopr/engine';
import { type ShotMap, type XY } from '@coopr/course';
import { useLocalStore } from '../local-store';
import { useActiveAdvicePolicy } from '../round-policy';
import { measuredSource } from "../club-call";
import { compareCarries, pairCarries, resolveTarget, targetFit, type CarryChoice } from './carry-options';

export function useCarryPlan(map: ShotMap, target: XY | null, hazardous: boolean, visible: boolean) {
  const { profiles, clubs, shots } = useLocalStore();
  const policy = useActiveAdvicePolicy();
  const allowed = visible;
  const bag = useMemo(
    () => ({ policy, profiles, candidateClubIds: clubs.filter((c) => c.slot === 'in_play').map((c) => c.id) }),
    [clubs, profiles, policy.mode, policy.confirmed, policy.competitive],
  );
  const options = useMemo(() => (allowed ? compareCarries(bag, map) : []), [allowed, bag, map]);
  const chosen = options.find((row) => row.target === target);
  const result =
    allowed && target ? resolveTarget(bag, map, target, hazardous, chosen) : { pick: null, spreadWarning: false };
  const pair = useMemo(() => allowed ? pairCarries(bag, options) : null, [allowed, bag, options]);
  return { allowed, options, chosen, pair, shots, ...result };
}

type Plan = ReturnType<typeof useCarryPlan>;

export function TargetAdvice({
  yards,
  hazardous,
  plan,
  onCompare,
}: {
  yards: number;
  hazardous: boolean;
  plan: Plan;
  onCompare: () => void;
}) {
  if (!plan.allowed) return null;
  const { pick, spreadWarning } = plan;
  const title = pick
    ? pick.label + ' · ' + Math.round(pick.carry) + ' yd carry'
    : hazardous
      ? 'Check the hazard before choosing a club'
      : spreadWarning
        ? 'Carry could reach a hazard'
        : yards <= 40
          ? 'Check your wedge distances'
          : 'No measured carry within 15 yd';
  const detail = pick
    ? (pick.band ? '' : 'Tentative · ') +
      targetFit(pick.carry, yards) +
      ' · ' +
      pick.count +
      ' ' +
      pick.environment +
      ' ' +
      (pick.count === 1 ? 'shot' : 'shots')
    : hazardous || spreadWarning
      ? 'Verify carry from your ball.'
      : plan.options.length
        ? 'Try a measured target.'
        : 'Check in-play carries in Bag.';
  return (
    <Pressable
      onPress={onCompare}
      accessibilityRole="button"
      accessibilityLabel="My carries"
      accessibilityValue={{ text: title + '. ' + detail }}
      accessibilityHint="Compare your measured targets."
      style={s.preview}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[s.strong, { color: hazardous || spreadWarning ? '#FFD487' : '#C3F65A' }]}>{title}</Text>
        <Text style={s.detail}>{detail}</Text>
      </View>
      <Text style={[s.strong, { color: '#fff', maxWidth: '35%' }]}>My carries ›</Text>
    </Pressable>
  );
}

export function CarryMenu({
  plan,
  yards,
  onSelect,
  onUseTeePlan,
  onClose,
}: {
  plan: Plan;
  yards: number;
  onSelect: (p: XY) => void;
  onUseTeePlan?: (plan: import('@coopr/engine').TeePlan) => void;
  onClose: () => void;
}) {
  // Map, preview and dismissal unmount this menu without changing the card.
  const current = useRef<typeof onUseTeePlan>(undefined);
  useLayoutEffect(() => {
    current.current = onUseTeePlan;
    return () => { current.current = undefined; };
  }, [onUseTeePlan]);
  if (!plan.allowed) return null;
  const { pair } = plan;
  const rows = [...plan.options].sort(
    (a, b) => Math.abs(a.pick.carry - yards) - Math.abs(b.pick.carry - yards) || b.pick.count - a.pick.count,
  );
  return (
    <>
      <View style={s.header}>
        <Text accessibilityRole="header" style={s.headerText}>
          My carries
        </Text>
        <Pressable style={s.back} accessibilityRole="button" accessibilityLabel="Map" onPress={onClose}>
          <Text style={s.strong}>Map</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={s.results}>
        {pair && <Pressable accessibilityRole="button" style={[s.card, { borderColor: '#B7E871' }]}
          onPress={() => onSelect(pair.first.target)}>
          <Text style={s.yard}>{pair.tentative ? 'Tentative lay-up estimate' : 'Estimated lay-up for your next club'}</Text>
          <Text style={s.strong}>{pair.first.pick.label} · {Math.round(pair.first.pick.carry)} yd → {pair.first.leave} yd left</Text>
          <Text style={s.note}>{pair.second.label} · {Math.round(pair.second.carry)} yd carry · {targetFit(pair.second.carry, pair.first.leave)}</Text>
          <Text style={s.detail}>{pair.first.pick.environment} · {pair.first.pick.count} and {pair.second.count} readings. Distance match only. Check both lines and the lie.</Text>
        </Pressable>}
        {pair && onUseTeePlan && (
          <Pressable accessibilityRole="button" style={s.card}
            onPress={() => {
              if (current.current !== onUseTeePlan) return;
              current.current = undefined;
              onUseTeePlan({
                first: pair.first.pick, second: pair.second, leave: pair.first.leave, tentative: pair.tentative,
              });
            }}>
            <Text style={s.strong}>Use as estimated tee plan</Text>
          </Pressable>
        )}
        <Text style={s.strong}>Current tee target · {yards} yd</Text>
        <Text style={s.note}>
          Tap a club to aim along the hole at your median carry. Options are sorted by distance from your current
          target.
        </Text>
        {rows.length > 0 && (
          <Text style={s.detail}>Estimates only. Check hazards from your ball before committing.</Text>
        )}
        {rows.length === 0 && (
          <View style={s.card}>
            <Text style={s.strong}>No eligible target here</Text>
            <Text style={s.note}>
              Check your in-play clubs and add a measured practice carry. Short shots,
              targets beyond center and mapped hazard conflicts are excluded.
            </Text>
          </View>
        )}
        {rows.map(({ pick, target, leave, profile }: CarryChoice, i) => {
          const source = measuredSource(profile, plan.shots);
          const shotCount = pick.count + ' ' + pick.environment + ' ' + (pick.count === 1 ? 'shot' : 'shots');
          const mode =
            profile.swingMode === 'starter' ? 'Unverified swing type' : profile.swingMode.replace(/_/g, ' ');
          const range = pick.band
            ? 'Carry P20–P80 · ' + Math.round(pick.band.low) + '–' + Math.round(pick.band.high) + ' yd'
            : 'Tentative · No spread shown';
          return (
            <Pressable
              key={i}
              style={[s.card, plan.chosen?.target === target && { borderColor: '#C3F65A' }]}
              accessibilityRole="button"
              accessibilityLabel={
                'Aim ' +
                Math.round(pick.carry) +
                ' yards with ' +
                pick.label +
                ', ' +
                shotCount +
                ', ' +
                mode +
                ', ' +
                leave +
                ' yards left. ' +
                targetFit(pick.carry, yards) +
                '. ' +
                range
              }
              accessibilityState={{ selected: plan.chosen?.target === target }}
              onPress={() => onSelect(target)}
            >
              <Text style={s.strong}>{pick.label}</Text>
              <Text style={s.yard}>
                {Math.round(pick.carry)} yd carry · {leave} yd left
              </Text>
              <Text style={s.note}>{targetFit(pick.carry, yards)} compared with your aim</Text>
              <Text style={s.detail}>
                {shotCount} · {mode}
              </Text>
              {source && <Text style={s.detail}>{source}</Text>}
              <Text style={s.detail}>{range}</Text>
            </Pressable>
          );
        })}
        <Text style={s.note}>
          Practice estimates from the card tee. No adjustments for wind, slope or roll. P20–P80 shows the middle of
          the recorded carry distances. It does not predict where your next shot will land.
        </Text>
      </ScrollView>
    </>
  );
}

const s = StyleSheet.create({
  preview: {
    marginHorizontal: 10,
    marginVertical: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 80,
    backgroundColor: '#193653',
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  header: { marginHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerText: { flex: 1, fontWeight: '800', fontSize: 23, color: 'white' },
  back: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#213F5B',
    justifyContent: 'center',
  },
  results: { paddingHorizontal: 16, paddingBottom: 14, gap: 10 },
  card: {
    backgroundColor: '#193653',
    borderRadius: 16,
    padding: 14,
    gap: 5,
    borderWidth: 1,
    borderColor: '#35516E',
  },
  strong: { color: 'white', fontWeight: '800', fontSize: 17 },
  yard: { color: '#C3F65A', fontWeight: '800', fontSize: 17 },
  detail: { color: '#C4D9EA', fontSize: 17 },
  note: { color: '#DBE6EE', fontSize: 17, lineHeight: 21 },
});
