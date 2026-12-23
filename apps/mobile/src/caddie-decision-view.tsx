import { useNumbers } from './golf';
import { ListenToPick } from './listen-to-pick';
import { PracticeCarry } from './practice-carry';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  buildCaddieDecision,
  calculateDistance,
  decisionIdentity,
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
  const calculated = input.distanceInput ? calculateDistance({ ...input.distanceInput, now: Date.now() }) : null;
  const distance = calculated && !('error' in calculated) ? calculated : null;
  const request: CaddieDecisionInput = {
    ...input,
    distance,
    numbers: active,
    profiles: store.profiles,
    scope: { ...input.scope, profileRevision: JSON.stringify([store.profiles, store.clubs, store.wedges]) },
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
  };
  return { decision: buildCaddieDecision(request), key: decisionIdentity(request), distance };
}

/** A card yardage never silently becomes the current ball-to-target distance. */
export function useHoleDecision(input: {
  courseId: string;
  roundId: string;
  hole: number;
  tee: string;
  cardYards: number | null;
  policy: RoundAdvicePolicy;
  gps?: { yards: number; time: number } | null;
}) {
  const scopeKey = JSON.stringify([input.courseId, input.roundId, input.hole, input.tee]);
  const [entry, setEntry] = useState({ scopeKey, text: '' });
  const text = entry.scopeKey === scopeKey ? entry.text : '';
  const manual = /^\d{1,3}(?:\.\d{1,2})?$/.test(text.trim()) && Number(text) > 0;
  const gps = !manual && input.gps;
  const rawYards = manual ? Number(text) : gps ? gps.yards : input.cardYards;
  const targetId = `${scopeKey}:${manual ? 'manual' : gps ? 'gps' : 'card'}`;
  const result = useDecision({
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
            headwindMph: null,
            elevationFeet: null,
            temperatureF: null,
            evidence: {
              raw: { source: manual ? 'manual' : gps ? 'gps' : 'card', observedAt: gps ? gps.time : null },
              wind: { source: 'weather' },
              elevation: { source: 'terrain', targetId },
              temperature: { source: 'weather' },
            },
          },
  });
  const editor = (
    <View style={{ gap: 10, padding: 8 }}>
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
      {result.decision.clubLabel && <ListenToPick decision={result.decision} />}
      <PracticeCarry key={scopeKey} suggested={result.decision.clubLabel} />
    </View>
  );
  return { ...result, editor, manual, gps: !!gps };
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
