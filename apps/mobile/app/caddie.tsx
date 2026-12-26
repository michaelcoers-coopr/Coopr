import { useActiveAdvicePolicy } from '../src/round-policy';
import { useDecision, DecisionEvidence } from '../src/caddie-decision-view';
import { useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { TonePicker } from '../src/clubhouse';
import { colors } from '@coopr/tokens';
import { useLocalStore } from '../src/local-store';
import { Button, Card, Muted, Screen, Title } from '../src/ui';

export default function CaddieScreen() {
  const { caddieName, setCaddieName } = useLocalStore();
  const [distance, setDistance] = useState('');
  const [front, setFront] = useState('');
  const policy = useActiveAdvicePolicy();
  const [asked, setAsked] = useState(false);
  const targetId = front.trim() ? 'manual-hazard' : 'manual-target';
  const checked = useDecision({
    scope: { roundId: 'standalone', courseId: 'manual', hole: 0, tee: '', targetId, profileRevision: '' },
    policy,
    metric: 'carry',
    distanceInput: {
      rawYards: Number(front.trim() ? front : distance),
      context: 'shot',
      target: { id: targetId, kind: front.trim() ? 'hazard' : 'manual' },
      headwindMph: null,
      elevationFeet: null,
      temperatureF: null,
      evidence: {
        raw: { source: 'manual' },
        wind: { source: 'weather' },
        elevation: { source: 'terrain', targetId },
        temperature: { source: 'weather' },
      },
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
      <TonePicker />
      <Muted>Enter your shot distance. Your bag sets the club pick, whatever your caddie’s tone.</Muted>
      <TextInput
        value={distance}
        onChangeText={setDistance}
        placeholder="Distance (yards)"
        keyboardType="decimal-pad"
        placeholderTextColor={colors.muted}
        style={styles.input}
      />
      <TextInput
        value={front}
        onChangeText={setFront}
        placeholder="Front carry to clear (optional)"
        keyboardType="decimal-pad"
        placeholderTextColor={colors.muted}
        style={styles.input}
      />
      <Button label="Ask" onPress={ask} />
      {asked ? (
        <Card>
          <DecisionEvidence decision={checked.decision} distance={checked.distance} />
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: {
    color: colors.navy,
    backgroundColor: colors.white,
    borderColor: colors.navy,
    borderWidth: 2,
    borderRadius: 14,
    minHeight: 56,
    paddingHorizontal: 14,
    fontSize: 20,
  },
});
