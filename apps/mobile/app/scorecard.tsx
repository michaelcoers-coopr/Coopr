import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, touch } from '@coopr/tokens';
import { loadHighCedarsPilot } from '@coopr/course';
import { useLocalStore } from '../src/local-store';
import { Button, Card, Muted, Screen, Title } from '../src/ui';

const pilot = loadHighCedarsPilot();

function versus(strokes: number, par: number | null): string {
  if (par == null) return '';
  const diff = strokes - par;
  if (diff === 0) return 'E';
  return diff > 0 ? `+${diff}` : String(diff);
}

function lastMark(tagged: readonly { hole: number; result: string }[], hole: number): string {
  const hits = tagged.filter((shot) => shot.hole === hole);
  return hits.length === 0 ? '—' : hits[hits.length - 1]!.result;
}

function stepCount(current: number | null, direction: 'down' | 'up'): number | null {
  if (direction === 'down') return current == null || current <= 0 ? null : current - 1;
  return current == null ? 1 : Math.min(99, current + 1);
}

function Counter({ hole, label, field, value, change }: {
  hole: number;
  label: string;
  field: string;
  value: number | null;
  change: (direction: 'down' | 'up') => void;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text accessibilityLiveRegion="polite" style={styles.value}>{value ?? '—'}</Text>
      {(['down', 'up'] as const).map((direction) => (
        <Pressable key={direction} accessibilityRole="button"
          accessibilityLabel={`Hole ${hole} ${field} ${direction === 'up' ? 'plus' : 'minus'}`}
          accessibilityValue={{ text: value == null ? 'Not recorded' : String(value) }}
          onPress={() => change(direction)}
          style={({ pressed }) => [styles.adjust, pressed && styles.pressed]}>
          <Text style={styles.sign}>{direction === 'up' ? '+' : '−'}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export default function ScorecardScreen() {
  const { holes, setStrokes, score, photoScorecards, putts, setPutts, penalties, setPenalties, tagged } = useLocalStore();
  const pars = pilot.record.scorecard;
  const knownPutts = putts.filter((count): count is number => count != null);
  const puttSum = knownPutts.reduce((sum, count) => sum + count, 0);
  const knownPenalties = penalties.filter((count): count is number => count != null);
  const penaltySum = knownPenalties.reduce((sum, count) => sum + count, 0);

  return (
    <Screen>
      <Title>Scorecard</Title>
      <Muted>High Cedars. Strokes only. The caddie cannot edit this card.</Muted>
      <Card>
        <Text style={styles.gross}>{score.holesEntered === 0 ? 'No strokes entered' : `Gross ${score.gross}`}</Text>
        <Muted>{`Front ${holes.slice(0, 9).some((strokes) => strokes != null) ? score.front : '—'} · Back ${holes.slice(9).some((strokes) => strokes != null) ? score.back : '—'} · Holes with a score ${score.holesEntered}`}</Muted>
        <Muted>{knownPutts.length === 0 ? 'Putts —' : `Putts ${puttSum} over ${knownPutts.length} holes`}</Muted>
        <Muted>{knownPenalties.length === 0 ? 'Penalties —' : `Penalties ${penaltySum} over ${knownPenalties.length} holes`}</Muted>
        <Muted>Putts and penalties are not added to the score. A blank is not zero. The last result is the last tag on that hole.</Muted>
        <Muted>Handicap is unknown. An estimate is not an official GHIN Handicap Index.</Muted>
      </Card>
      {photoScorecards.map((card) => (
        <Card key={card.id}>
          <Muted>{`${card.courseName ?? 'Course name unknown'} from a photo${card.sourceApp ? `, ${card.sourceApp}` : ''}${card.capturedOn ? `, ${card.capturedOn}` : ''}. This does not replace the High Cedars card.`}</Muted>
          {card.holes.map((hole) => (
            <Muted key={hole.hole}>{`Hole ${hole.hole} · par ${hole.par ?? '—'} · SI ${hole.strokeIndex ?? '—'} · ${hole.yardage ?? '—'} · strokes ${hole.strokes ?? '—'}`}</Muted>
          ))}
        </Card>
      ))}
      {holes.map((strokes, index) => {
        const number = index + 1;
        const par = pars.find((item) => item.holeNumber === number)?.par ?? null;
        const mark = lastMark(tagged, number);
        const result = strokes == null ? '' : versus(strokes, par);
        return (
          <View key={number} style={styles.section}>
            {index === 0 || index === 9 ? (
              <Text accessibilityRole="header" style={styles.nine}>{index === 0 ? 'Front nine' : 'Back nine'}</Text>
            ) : null}
            <Card>
              <Text accessibilityRole="header" style={styles.hole}>
                {`Hole ${number} · Par ${par ?? '—'}${result ? ' · ' + result : ''}`}
              </Text>
              {mark !== '—' ? <Muted>{`Last tag · ${mark}`}</Muted> : null}
              <Counter hole={number} label="Strokes" field="score" value={strokes}
                change={direction => setStrokes(number, direction === 'up' ? (strokes ?? 0) + 1 : strokes == null || strokes <= 1 ? null : strokes - 1)} />
              <Counter hole={number} label="Putts" field="putts" value={putts[index] ?? null}
                change={direction => setPutts(number, stepCount(putts[index] ?? null, direction))} />
              <Counter hole={number} label="Penalties" field="penalties" value={penalties[index] ?? null}
                change={direction => setPenalties(number, stepCount(penalties[index] ?? null, direction))} />
            </Card>
          </View>
        );
      })}
      <Button label="Back to the hole" onPress={() => router.push('/play')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  gross: { color: colors.navy, fontSize: 36, fontWeight: '800' },
  nine: { color: colors.navy, fontSize: 24, fontWeight: '800', marginTop: 8 },
  section: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hole: { color: colors.navy, fontSize: 21, fontWeight: '800' },
  label: { flex: 1, color: colors.muted, fontSize: 17, fontWeight: '600' },
  value: { minWidth: 30, color: colors.navy, fontSize: 21, fontWeight: '800', textAlign: 'center' },
  adjust: { minWidth: touch, minHeight: touch, borderRadius: 16, borderWidth: 2, borderColor: colors.navy, justifyContent: 'center', alignItems: 'center' },
  pressed: { backgroundColor: colors.line },
  sign: { fontSize: 24, color: colors.navy, fontWeight: '700' },
});
