import { ListenToPick } from './listen-to-pick';
import { PracticeCarry } from './practice-carry';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { adviceMode, buildCaddieDecision, calculateDistance, decisionIdentity, type CaddieDecision, type CaddieDecisionInput, type DistanceInput, type DistanceResult, type RoundAdvicePolicy } from '@coopr/engine';
import { useLocalStore } from './local-store';

export function useDecision(input: Omit<CaddieDecisionInput, 'profiles' | 'candidateClubIds' | 'wedges' | 'distance'> & { distanceInput: DistanceInput | null }) {
  const store = useLocalStore();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const calculated = input.distanceInput ? calculateDistance({ ...input.distanceInput, now }) : null;
  const distance = calculated && !('error' in calculated) ? calculated : null;
  const request: CaddieDecisionInput = { ...input, distance, profiles: store.profiles,
    scope: { ...input.scope, profileRevision: JSON.stringify([store.profiles, store.clubs, store.wedges]) },
    candidateClubIds: store.clubs.filter(c => c.slot === 'in_play').map(c => c.id),
    wedges: store.clubs.filter(c => c.slot === 'in_play').flatMap(c => Object.entries(store.wedges[c.id] ?? {}).map(([length, carryYards]) => ({ clubId: c.id, clubLabel: c.label, length: length as 'full' | 'half' | 'three_quarter', carryYards: carryYards ?? null }))),
  };
  return { decision: buildCaddieDecision(request), key: decisionIdentity(request), distance };
}

/** A card yardage never silently becomes the current ball-to-target distance. */
export function useHoleDecision(input: { courseId: string; roundId: string; hole: number; tee: string; cardYards: number | null; policy: RoundAdvicePolicy }) {
  const scopeKey = JSON.stringify([input.courseId, input.roundId, input.hole, input.tee]);
  const [entry, setEntry] = useState({ scopeKey, text: '' });
  const text = entry.scopeKey === scopeKey ? entry.text : '';
  const manual = text.trim() !== '';
  const rawYards = manual ? Number(text) : input.cardYards;
  const targetId = `${scopeKey}:${manual ? 'manual' : 'card'}`;
  const result = useDecision({
    scope: { ...input, targetId, profileRevision: '' }, policy: input.policy, metric: 'carry',
    distanceInput: rawYards == null ? null : {
      rawYards, context: manual ? 'shot' : 'holeCard', target: { id: targetId, kind: manual ? 'manual' : 'hole' },
      headwindMph: null, elevationFeet: null, temperatureF: null,
      evidence: { raw: { source: manual ? 'manual' : 'card' }, wind: { source: 'weather' }, elevation: { source: 'terrain', targetId }, temperature: { source: 'weather' } },
    },
  });
  const editor = adviceMode(input.policy) === 'practice' ? <View style={{gap: 10, padding: 8}}>
    <Text style={styles.text}>How far is your target in yards?</Text>
    <TextInput accessibilityLabel="Current shot distance" keyboardType="decimal-pad" value={text}
      onChangeText={value => setEntry({ scopeKey, text: value })} placeholder="Enter measured yards" placeholderTextColor="#B6C1D0"
      style={{ minHeight: 56, color: '#FFFFFF', borderColor: '#FFFFFF', borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 18 }} />
    <Text style={styles.text}>Measure from your ball. Check hazard clearance separately.</Text>
    {manual && result.decision.clubLabel && <ListenToPick decision={result.decision} />}
    <PracticeCarry key={scopeKey} suggested={result.decision.clubLabel} />
  </View> : null;
  return { ...result, editor, manual };
}
export function DecisionEvidence({ decision, distance }: { decision: CaddieDecision; distance?: DistanceResult | null }) {
  const [details, setDetails] = useState(false);
  const observationLabel = (observed: number | null | undefined) => {
    if (observed == null || !Number.isFinite(observed) || Math.abs(observed) > 8.64e15) return 'observation time unknown';
    const age = Date.now() - observed;
    return `${new Date(observed).toISOString()} · ${age < 0 ? 'future timestamp; unavailable' : `${Math.floor(age / 60000)} min old`}`;
  };
  return <View style={styles.body}>
    <Text style={styles.action}>{decision.action}</Text>
    <Text style={styles.text}>{decision.reason}</Text>
    {decision.observedBand && <Text style={styles.text}>{`${decision.sampleCount} shots · short, median and long ${decision.observedBand.metric} (P20/50/80) ${Math.round(decision.observedBand.p20)} / ${Math.round(decision.observedBand.p50)} / ${Math.round(decision.observedBand.p80)} yd`}</Text>}
    {decision.status !== 'restricted' && distance && <Pressable accessibilityRole="button" accessibilityState={{expanded:details}}
      style={{minHeight:52, justifyContent:'center'}} onPress={()=>setDetails(!details)}>
      <Text style={[styles.text,{color:'#B7E871'}]}>{details ? 'Hide calculation' : 'How was this calculated?'}</Text>
    </Pressable>}
    {details && decision.evidence.map((line, i) => <Text key={i} style={styles.text}>{line}</Text>)}
    {details && decision.status !== 'restricted' && distance ? <>
      <Text style={styles.text}>{`Target: ${distance.context === 'holeCard' ? 'scorecard overview' : distance.target.kind} · source: ${distance.evidence.raw.source}.`}</Text>
      <Text style={styles.text}>{`Distance observation: ${distance.evidence.raw.provider ?? distance.evidence.raw.source} · ${observationLabel(distance.evidence.raw.observedAt)}.${distance.unavailableReasons.raw ? ` ${distance.unavailableReasons.raw}` : ''}`}</Text>
      {(['wind', 'elevation', 'temperature'] as const).map(key => {
        const term = distance[key];
        const source = distance.evidence[key];
        const when = observationLabel(source.observedAt);
        return <Text key={key} style={styles.text}>{`${key[0]!.toUpperCase()}${key.slice(1)}: ${term ? `${Math.round(term.yards)} yd` : 'unavailable'} · ${source.provider ?? source.source} · ${when}.${distance.unavailableReasons[key] ? ` ${distance.unavailableReasons[key]}` : ''}`}</Text>;
      })}
      <Text style={styles.text}>Mapped or illustrated hazards do not establish clearance. Verify the required carry from your current ball.</Text>
    </> : null}
  </View>;
}
const styles = StyleSheet.create({ body: { gap: 8, padding: 8, backgroundColor: '#0B1F3A' }, action: { fontSize: 19, fontWeight: '800', color: '#FFFFFF' }, text: { fontSize: 16, lineHeight: 22, color: '#FFFFFF' } });
