import { useActiveAdvicePolicy } from '../src/round-policy';
import { useDecision, DecisionEvidence } from '../src/caddie-decision-view';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { PERSONALITY_LABELS, PERSONALITIES, type DistanceMetric } from '@coopr/domain';
import { colors } from '@coopr/tokens';
import { orderedLines, recommend } from '@coopr/engine';
import { useLocalStore } from '../src/local-store';
import { Button, Card, Choice, Lines, Muted, Screen, Title } from '../src/ui';

export default function CaddieScreen() {
  const { profiles, caddieName, personality, personalityLabel, founderTools, setCaddieName, setPersonality } = useLocalStore();
  const [distance, setDistance] = useState('');
  const [metric, setMetric] = useState<DistanceMetric>('carry');
  const [front, setFront] = useState('');
  const policy = useActiveAdvicePolicy();
  const [asked, setAsked] = useState(false);
  const targetId = front.trim() ? 'manual-hazard' : 'manual-target';
  const checked = useDecision({
    scope: { roundId: 'standalone', courseId: 'manual', hole: 0, tee: '', targetId, profileRevision: '' },
    policy, metric,
    distanceInput: { rawYards: Number(front.trim() ? front : distance), context: 'shot',
      target: { id: targetId, kind: front.trim() ? 'hazard' : 'manual' },
      headwindMph: null, elevationFeet: null, temperatureF: null,
      evidence: { raw: { source: 'manual' }, wind: { source: 'weather' }, elevation: { source: 'terrain', targetId }, temperature: { source: 'weather' } },
    },
  });
  const ask = () => setAsked(true);

  return (
    <Screen>
      <Title>{caddieName || 'Caddie'}</Title>
      <TextInput
        value={caddieName}
        onChangeText={setCaddieName}
        placeholder="Caddie name"
        placeholderTextColor={colors.muted}
        style={styles.input}
        accessibilityLabel="Caddie name"
      />
      <Muted>The default stays COOPR, Funny but Knowledgeable, until you pick another. The hole screen uses this tone.</Muted>
      <View style={styles.wrap}>
        {PERSONALITIES.map((item) => (
          <Choice key={item} label={PERSONALITY_LABELS[item]} selected={personality === item} onPress={() => setPersonality(item)} />
        ))}
      </View>
      <Muted>
        Manual distance uses the measured shots and active clubs saved on this device. A personality cannot change the club decision.
      </Muted>
      <TextInput value={distance} onChangeText={setDistance} placeholder="Distance (yards)" keyboardType="decimal-pad" placeholderTextColor={colors.muted} style={styles.input} />
      <View style={styles.row}>
        {(['carry', 'total'] as const).map((item) => (
          <Text key={item} onPress={() => setMetric(item)} style={[styles.chip, item === metric && styles.chipOn]}>
            {item}
          </Text>
        ))}
      </View>
      <TextInput value={front} onChangeText={setFront} placeholder="Front carry to clear (optional)" keyboardType="decimal-pad" placeholderTextColor={colors.muted} style={styles.input} />
      <Button label="Ask" onPress={ask} />
      {asked ? (
        <Card>
          <DecisionEvidence decision={checked.decision} distance={checked.distance} />
        </Card>
      ) : null}
      <Muted>
        {profiles.length === 0
          ? 'No measured profiles yet. Practice first.'
          : `${profiles.length} profile${profiles.length === 1 ? '' : 's'} on this device.`}
      </Muted>
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { color: colors.navy, backgroundColor: colors.white, borderColor: colors.navy, borderWidth: 2, borderRadius: 14, minHeight: 56, paddingHorizontal: 14, fontSize: 20 },
  row: { flexDirection: 'row', gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { color: colors.navy, borderColor: colors.navy, borderWidth: 2, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 12, fontSize: 18, fontWeight: '700', overflow: 'hidden' },
  chipOn: { color: colors.white, backgroundColor: colors.navy, borderColor: colors.navy },
});
