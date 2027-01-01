import { WhyIsOpen } from './hole/panel-lifetime';
import { cardConditions, type CardConditions } from './card-conditions';
import { useNumbers } from './golf';
import { ListenToPick } from './listen-to-pick';
import { PracticeCarry } from './practice-carry';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  buildCaddieDecision,
  calculateDistance,
  decisionIdentity,
  withTeePlan,
  type TeePlan,
  type CaddieDecision,
  type CaddieDecisionInput,
  type DistanceInput,
  type DistanceResult,
  type RoundAdvicePolicy,
} from '@coopr/engine';
import { useLocalStore } from './local-store';

export function useDecision(
  input: Omit<CaddieDecisionInput, 'profiles' | 'candidateClubIds' | 'wedges' | 'distance'> & {
    distanceInput: DistanceInput | null;
  },
) {
  const store = useLocalStore();
  const { active } = useNumbers();
  const [, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const now = Date.now();
    const deadlines: number[] = [];
    const raw = input.distanceInput?.evidence?.raw;
    const wind = input.distanceInput?.evidence?.wind;
    const temperature = input.distanceInput?.evidence?.temperature;
    if (raw?.source === 'gps' && raw.observedAt != null) deadlines.push(raw.observedAt + 30_000);
    const weatherLimit = wind?.provider === 'station' || temperature?.provider === 'station' ? 60 * 60_000 : 15 * 60_000;
    if (wind?.observedAt != null) deadlines.push(wind.observedAt + weatherLimit);
    if (temperature?.observedAt != null) deadlines.push(temperature.observedAt + weatherLimit);
    const next = deadlines.filter((time) => time > now).sort((a, b) => a - b)[0];
    if (next == null) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, next - now));
    return () => clearTimeout(timer);
  }, [input.distanceInput]);
  const calculated = input.distanceInput ? calculateDistance({ ...input.distanceInput, now: Date.now() }) : null;
  const distance = calculated && !('error' in calculated) ? calculated : null;
  const bag = {
    numbers: active,
    profiles: store.profiles,
    candidateClubIds: store.clubs.length
      ? store.clubs.filter((c) => c.slot === 'in_play').map((c) => c.id)
      : active.map((n) => n.clubId),
    wedges: store.clubs
      .filter((c) => c.slot === 'in_play')
      .flatMap((c) =>
        Object.entries(store.wedges[c.id] ?? {}).map(([length, carryYards]) => ({
          clubId: c.id,
          clubLabel: c.label,
          length: length as 'full' | 'half' | 'three_quarter',
          carryYards: carryYards ?? null,
        })),
      ),
    profileRevision: JSON.stringify([store.profiles, store.clubs, store.wedges]),
  };
  const request: CaddieDecisionInput = {
    ...input,
    distance,
    numbers: bag.numbers,
    profiles: bag.profiles,
    scope: { ...input.scope, profileRevision: bag.profileRevision },
    candidateClubIds: bag.candidateClubIds,
    wedges: bag.wedges,
  };
  const rebuild = (
    nextInput: typeof input,
    now = Date.now(),
  ) => {
    const nextCalculated = nextInput.distanceInput ? calculateDistance({ ...nextInput.distanceInput, now }) : null;
    const nextDistance = nextCalculated && !('error' in nextCalculated) ? nextCalculated : null;
    const nextRequest: CaddieDecisionInput = {
      ...nextInput,
      distance: nextDistance,
      numbers: bag.numbers,
      profiles: bag.profiles,
      scope: { ...nextInput.scope, profileRevision: bag.profileRevision },
      candidateClubIds: bag.candidateClubIds,
      wedges: bag.wedges,
    };
    return { decision: buildCaddieDecision(nextRequest), key: decisionIdentity(nextRequest), distance: nextDistance };
  };
  return { decision: buildCaddieDecision(request), key: decisionIdentity(request), distance, rebuild };
}

/** A card yardage never silently becomes the current ball-to-target distance. */
export function useHoleDecision(input: {
  courseId: string;
  roundId: string;
  hole: number;
  tee: string;
  cardYards: number | null;
  cardConditions?: CardConditions;
  policy: RoundAdvicePolicy;
  gps?: { yards: number; time: number } | null;
}) {
  const scopeKey = JSON.stringify([input.courseId, input.roundId, input.hole, input.tee]);
  const [entry, setEntry] = useState({ scopeKey, text: '' });
  const text = entry.scopeKey === scopeKey ? entry.text : '';
  const typed = text.trim();
  const manual = /^\d{1,3}(?:\.\d{1,2})?$/.test(typed) && Number(typed) > 0;
  const pendingManual = typed.length > 0 && !manual;
  const [selection, select] = useState<{ visit: object; plan: TeePlan } | null>(null);
  let gps = !manual && !pendingManual && input.gps;
  // The location provider already gates accuracy and course proximity. A delayed
  // fix must also be usable as a shot before it displaces an explicit plan.
  if (gps && (input.courseId === 'auburn' || input.courseId === 'high-cedars')) {
    const fix = calculateDistance({
      context: 'shot', rawYards: gps.yards, now: Date.now(),
      headwindMph: null, elevationFeet: null, temperatureF: null,
      evidence: { raw: { source: 'gps', observedAt: gps.time } },
    });
    if ('error' in fix || fix.unavailableReasons.raw) gps = null;
  }
  const rawYards = pendingManual ? null : manual ? Number(text) : gps ? gps.yards : input.cardYards;
  const targetId = `${scopeKey}:${manual ? 'manual' : gps ? 'gps' : pendingManual ? 'pending' : 'card'}`;
  const conditions = cardConditions(manual || gps || pendingManual ? undefined : input.cardConditions, input.hole, targetId);
  const base = useDecision({
    scope: {
      courseId: input.courseId,
      roundId: input.roundId,
      hole: input.hole,
      tee: input.tee,
      targetId,
      profileRevision: '',
    },
    gpsTargetVerified: !!gps,
    policy: input.policy,
    metric: 'carry',
    distanceInput:
      rawYards == null
        ? null
        : {
            rawYards,
            context: manual || gps ? 'shot' : 'holeCard',
            target: { id: targetId, kind: manual ? 'manual' : gps ? 'green' : 'hole' },
            ...conditions,
            evidence: {
              ...conditions.evidence,
              raw: { source: manual ? 'manual' : gps ? 'gps' : 'card', observedAt: gps ? gps.time : null },
            },
          },
  });
  // A return to identical inputs is a new visit. Old planner callbacks cannot
  // restore a choice after a manual shot, GPS fix, bag edit or hole change.
  const visit = useMemo(() => ({}), [base.key]);
  useEffect(() => {
    if (selection && selection.visit !== visit) select(null);
  }, [visit, selection]);
  const canPlan = !manual && !pendingManual && !gps && !!base.decision.rawYards &&
    (input.courseId === 'auburn' || input.courseId === 'high-cedars');
  // A callback belongs to one committed visit and selection, even when the
  // replacement uses exactly the same clubs. Consume it before scheduling state.
  const active = useRef<object | null>(null);
  const choice = useMemo(() => ({}), [visit, selection, canPlan]);
  useLayoutEffect(() => {
    active.current = choice;
    return () => { active.current = null; };
  }, [choice]);
  const commit = useCallback((next: TeePlan) => {
    if (active.current !== choice) return;
    active.current = null;
    select({ visit, plan: next });
  }, [choice, visit]);
  const onUseTeePlan = canPlan ? commit : undefined;
  const plan = canPlan && selection?.visit === visit ? selection.plan : null;
  const result = plan
    ? { ...base, decision: withTeePlan(base.decision, plan), key: JSON.stringify([base.key, plan]) }
    : base;
  const live = useRef(result.decision);
  live.current = result.decision;
  const deadlines = useRef<number[]>([]);
  deadlines.current = [
    gps && typeof gps === 'object' ? gps.time + 30_000 : null,
    conditions.evidence.wind.observedAt != null ? conditions.evidence.wind.observedAt + (conditions.evidence.wind.provider === 'station' ? 60 * 60_000 : 15 * 60_000) : null,
    conditions.evidence.temperature.observedAt != null ? conditions.evidence.temperature.observedAt + (conditions.evidence.temperature.provider === 'station' ? 60 * 60_000 : 15 * 60_000) : null,
  ].filter((time): time is number => time != null);
  const currentDecision = () => {
    const now = Date.now();
    if (!deadlines.current.some((time) => now >= time)) return live.current;
    let nextGps = !manual && !pendingManual ? input.gps : null;
    if (nextGps && (input.courseId === 'auburn' || input.courseId === 'high-cedars')) {
      const fix = calculateDistance({
        context: 'shot', rawYards: nextGps.yards, now,
        headwindMph: null, elevationFeet: null, temperatureF: null,
        evidence: { raw: { source: 'gps', observedAt: nextGps.time } },
      });
      if ('error' in fix || fix.unavailableReasons.raw) nextGps = null;
    }
    const nextRaw = pendingManual ? null : manual ? Number(text) : nextGps ? nextGps.yards : input.cardYards;
    const nextTarget = `${scopeKey}:${manual ? 'manual' : nextGps ? 'gps' : pendingManual ? 'pending' : 'card'}`;
    const nextConditions = cardConditions(manual || nextGps || pendingManual ? undefined : input.cardConditions, input.hole, nextTarget);
    const rebuilt = base.rebuild({
      scope: {
        courseId: input.courseId, roundId: input.roundId, hole: input.hole, tee: input.tee,
        targetId: nextTarget, profileRevision: '',
      },
      gpsTargetVerified: !!nextGps,
      policy: input.policy,
      metric: 'carry',
      distanceInput: nextRaw == null ? null : {
        rawYards: nextRaw,
        context: manual || nextGps ? 'shot' : 'holeCard',
        target: { id: nextTarget, kind: manual ? 'manual' : nextGps ? 'green' : 'hole' },
        ...nextConditions,
        evidence: {
          ...nextConditions.evidence,
          raw: { source: manual ? 'manual' : nextGps ? 'gps' : 'card', observedAt: nextGps ? nextGps.time : null },
        },
      },
    }, now);
    const nextPlan = plan && !manual && !pendingManual && !nextGps ? plan : null;
    return nextPlan ? withTeePlan(rebuilt.decision, nextPlan) : rebuilt.decision;
  };
  const editor = (
    <View style={{ gap: 10, padding: 8 }}>
      {plan && (
        <WhyIsOpen.Consumer>
          {(isOpen) => (
            <Pressable accessibilityRole="button" style={{ minHeight: 48 }} onPress={() => {
              if (!isOpen() || active.current !== choice) return;
              active.current = null;
              select(null);
            }}>
              <Text style={styles.text}>Clear tee plan</Text>
            </Pressable>
          )}
        </WhyIsOpen.Consumer>
      )}
      <Text style={styles.text}>How far is your target in yards?</Text>
      <TextInput
        accessibilityLabel="Current shot distance"
        keyboardType="decimal-pad"
        value={text}
        onChangeText={(value) => setEntry({ scopeKey, text: value })}
        placeholder="Enter measured yards"
        placeholderTextColor="#B6C1D0"
        style={{
          minHeight: 56,
          color: '#FFFFFF',
          borderColor: '#FFFFFF',
          borderWidth: 1,
          borderRadius: 12,
          paddingHorizontal: 12,
          fontSize: 18,
        }}
      />
      {!!text && !manual && (
        <Text accessibilityRole="alert" style={styles.text}>
          Enter 1 to 999 yards, or clear this field.
        </Text>
      )}
      <Text style={styles.text}>Measure from your ball. Check hazard clearance separately.</Text>
      {result.decision.clubLabel && <ListenToPick decision={result.decision} current={currentDecision} />}
      <PracticeCarry key={scopeKey} suggested={result.decision.clubLabel} />
    </View>
  );
  const setShotYards = (yards: number) => {
    if (!Number.isFinite(yards) || yards <= 0 || yards > 999) return;
    setEntry({ scopeKey, text: String(Math.round(yards)) });
  };
  return { ...result, editor, manual, gps: !!gps, onUseTeePlan, setShotYards };
}
export function DecisionEvidence({
  decision,
  distance,
}: {
  decision: CaddieDecision;
  distance?: DistanceResult | null;
}) {
  const [details, setDetails] = useState(false);
  return (
    <View style={styles.body}>
      <Text style={styles.action}>{decision.action}</Text>
      <Text style={styles.text}>{decision.reason}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: details }}
        style={{ minHeight: 48, justifyContent: 'center' }}
        onPress={() => setDetails(!details)}
      >
        <Text style={[styles.text, { color: '#C3F65A' }]}>{details ? 'Hide calculation' : 'How we chose it'}</Text>
      </Pressable>
      {details && (
        <Text style={styles.text}>
          We compare the distance with your clubs in play. A total includes roll. Check what you need to fly over
          trouble separately.
        </Text>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  body: { gap: 8, padding: 8, backgroundColor: '#0B1F3A' },
  action: { fontSize: 19, fontWeight: '800', color: '#FFFFFF' },
  text: { fontSize: 17, lineHeight: 22, color: '#FFFFFF' },
});
