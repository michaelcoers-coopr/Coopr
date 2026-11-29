import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { colors, signal } from '@coopr/tokens';
import {
  ageAllowed,
  analyzeSwing,
  frameRateCheck,
  fullBodyInFrame,
  saveTendencies,
  trimSwing,
  type PoseFrame,
  type SwingReport,
} from '@coopr/swing';
import { Button, Card, Choice, Muted, Screen, Title } from '../src/ui';
import { useDisplayFace } from '../src/design/display-font';
import { readRecordedClip } from '../src/swing/read';
import { writeSwingMemory } from '../src/swing/memory';

const RATES = [30, 60, 120, 240] as const;

export default function SwingCheckScreen() {
  const display = useDisplayFace();
  const [age, setAge] = useState<boolean | null>(null);
  const [fps, setFps] = useState<number>(120);
  const [frames, setFrames] = useState<PoseFrame[] | null>(null);
  const [fromCamera, setFromCamera] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [report, setReport] = useState<SwingReport | null>(null);

  const rate = frameRateCheck(fps);
  const body = fromCamera && frames?.[0] ? fullBodyInFrame(frames[0], 400, 480) : null;
  const trim = frames ? trimSwing(frames) : null;
  const tempo = report?.measure?.tempoRatio;

  const read = async () => {
    if (!ageAllowed(age === true)) return;
    const clip = await readRecordedClip('on-device');
    setFrames(clip.frames);
    setFromCamera(false);
    setNote(clip.note);
    const next = analyzeSwing(clip.frames);
    setReport(next);
    const memory = saveTendencies(next, new Date().toISOString());
    if (memory) writeSwingMemory(memory);
  };

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: false, title: 'Swing check' }} />
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}>
        <Text style={styles.backText}>‹ Back</Text>
      </Pressable>
      <Text style={styles.kicker}>PROTOTYPE</Text>
      <Title>Swing check</Title>
      <Muted>Face-on, one phone. The clip stays on this phone. Nothing here is club speed or a score.</Muted>
      {age !== true ? (
        <Card>
          <Muted>Swing capture is for ages 13 and up.</Muted>
          <Button label="I am 13 or older" onPress={() => setAge(true)} />
          <Button label="I am under 13" tone="ghost" onPress={() => setAge(false)} />
          {age === false ? <Muted>This check stays closed.</Muted> : null}
        </Card>
      ) : (
        <>
          <View style={styles.stage} accessibilityLabel="Face-on outline">
            <View style={[styles.outline, body === false && styles.outlineBad, body === true && styles.outlineGood]}>
              <View style={styles.head} />
              <View style={styles.torso} />
              <View style={styles.legs} />
            </View>
            <Text style={styles.stageLabel}>Stand inside the outline. Face the phone. Full body, hat to shoes.</Text>
          </View>
          <Card>
            <Muted>{body == null ? 'Full body is checked when Apple Vision reads the clip. This sample is not a camera frame.' : body ? 'Full body is in frame.' : 'A joint is outside the frame or too unsure.'}</Muted>
            <Muted>{rate.note}</Muted>
            <View style={styles.rates}>
              {RATES.map((item) => (
                <Choice key={item} label={`${item}`} selected={fps === item} onPress={() => setFps(item)} accessibilityLabel={`${item} frames a second`} />
              ))}
            </View>
          </Card>
          <Button label="Read the clip" onPress={() => void read()} />
          {note ? <Muted>{note}</Muted> : null}
          {trim ? <Muted>{`Estimated trim ${Math.round(trim.startMs)} ms to ${Math.round(trim.endMs)} ms.`}</Muted> : null}
          {report && !report.ok ? <Muted>{report.reason}</Muted> : null}
          {tempo != null && report?.measure ? (
            <Card>
              <Text style={[styles.num, { fontFamily: display }]}>{report.measure.tempoRatio?.toFixed(1)}</Text>
              <Muted>Estimated tempo, backswing to downswing. Body heights, not yards.</Muted>
              <Muted>{`Backswing ${Math.round(report.measure.backswingMs ?? 0)} ms. Downswing ${Math.round(report.measure.downswingMs ?? 0)} ms.`}</Muted>
            </Card>
          ) : null}
          {report?.cards.map((card) => (
            <Card key={card.id} warning>
              <Text style={styles.cardTitle}>{card.title}</Text>
              <Text style={[styles.numSmall, { fontFamily: display }]}>{card.measured.toFixed(2)}</Text>
              <Muted>{`Provisional cut ${card.threshold}. Estimated.`}</Muted>
              <Muted>{card.why}</Muted>
              <Muted>{card.drill}</Muted>
            </Card>
          ))}
          {report?.roast ? (
            <Card>
              <Muted>COOPR</Muted>
              <Muted>{report.roast}</Muted>
            </Card>
          ) : null}
          {report?.ok && report.cards.length === 0 ? <Muted>Estimated. None of the three provisional checks fired.</Muted> : null}
          {report?.caddie ? <Muted>Saved for the caddie on this phone. The clip was not saved.</Muted> : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', minWidth: 56, minHeight: 56, justifyContent: 'center' },
  backText: { color: colors.navy, fontSize: 17, fontWeight: '800' },
  kicker: { color: colors.red, fontSize: 13, fontWeight: '800', letterSpacing: 1 },
  stage: { backgroundColor: colors.white, borderRadius: 24, padding: 16, gap: 12, alignItems: 'center' },
  outline: { width: 160, height: 280, borderWidth: 3, borderColor: colors.navy, borderRadius: 80, alignItems: 'center', justifyContent: 'center', gap: 8 },
  outlineGood: { borderColor: signal.go },
  outlineBad: { borderColor: colors.red },
  head: { width: 36, height: 36, borderRadius: 18, borderWidth: 3, borderColor: colors.navy },
  torso: { width: 72, height: 84, borderRadius: 20, borderWidth: 3, borderColor: colors.navy },
  legs: { width: 64, height: 72, borderTopWidth: 3, borderColor: colors.navy },
  stageLabel: { color: colors.navy, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  rates: { gap: 8 },
  num: { color: colors.navy, fontSize: 56, lineHeight: 60 },
  numSmall: { color: colors.navy, fontSize: 40, lineHeight: 44 },
  cardTitle: { color: colors.navy, fontSize: 20, fontWeight: '800' },
});
