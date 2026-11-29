import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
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
  type SwingHand,
  type SwingReport,
} from '@coopr/swing';
import { Button, Card, Choice, Muted, Screen, Title } from '../src/ui';
import { useDisplayFace } from '../src/design/display-font';
import { profileHand } from '../src/swing/hand';
import { hydrateAgeGate, installAgeFileStore, saveAgeGate, writeSwingMemory } from '../src/swing/memory';
import { readRecordedClip, sampleRead } from '../src/swing/read';

const RATES = [30, 60, 120, 240] as const;

export default function SwingCheckScreen() {
  const display = useDisplayFace();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [ageReady, setAgeReady] = useState(false);
  const [age, setAge] = useState<boolean | null>(null);
  const [hand, setHand] = useState<SwingHand>(profileHand);
  const [fps, setFps] = useState<number>(120);
  const [clip, setClip] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [frames, setFrames] = useState<PoseFrame[] | null>(null);
  const [clipSize, setClipSize] = useState<{ width: number; height: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [report, setReport] = useState<SwingReport | null>(null);

  useEffect(() => {
    let stop = false;
    void (async () => {
      try {
        const fileSystem = await import('expo-file-system/legacy');
        const root = fileSystem.documentDirectory;
        if (root) {
          const path = `${root}coopr.swing.age.v1`;
          installAgeFileStore({
            read: async () => {
              const info = await fileSystem.getInfoAsync(path);
              if (!info.exists) return null;
              return fileSystem.readAsStringAsync(path);
            },
            write: async (value) => {
              await fileSystem.writeAsStringAsync(path, value);
            },
          });
        }
      } catch {
        installAgeFileStore(null);
      }
      const stored = await hydrateAgeGate();
      if (!stop) {
        setAge(stored);
        setAgeReady(true);
      }
    })();
    return () => {
      stop = true;
    };
  }, []);

  useEffect(() => {
    if (!report) return;
    const id = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    return () => clearTimeout(id);
  }, [report]);

  const rate = frameRateCheck(fps);
  const body = frames?.[0] && clipSize ? fullBodyInFrame(frames[0], clipSize.width, clipSize.height) : null;
  const trim = frames ? trimSwing(frames, { hand }) : null;
  const tempo = report?.measure?.tempoRatio;
  const allowed = ageAllowed(age === true);
  const cameraOn = permission?.granted === true;
  const cameraBlocked = permission != null && permission.granted === false && permission.canAskAgain === false;

  const answerAge = (allowedAge: boolean) => {
    void saveAgeGate(allowedAge);
    setAge(allowedAge);
  };

  const apply = (nextFrames: PoseFrame[], nextNote: string, size: { width: number; height: number } | null) => {
    setFrames(nextFrames);
    setClipSize(size);
    setNote(nextNote);
    const next = analyzeSwing(nextFrames, { hand, size });
    setReport(next);
    const memory = saveTendencies(next, new Date().toISOString());
    if (memory) writeSwingMemory(memory);
  };

  const readClip = async () => {
    if (!allowed) return;
    if (!clip) {
      setNote('Record a clip first. The sample is the other button.');
      setReport(null);
      return;
    }
    const read = await readRecordedClip(clip);
    apply(read.frames, read.note, read.size);
  };

  const trySample = () => {
    if (!allowed) return;
    const sample = sampleRead();
    apply(sample.frames, sample.note, null);
  };

  const record = async () => {
    if (!cameraRef.current || recording) return;
    setRecording(true);
    setClip(null);
    setReport(null);
    try {
      const recorded = await cameraRef.current.recordAsync({ maxDuration: 8 });
      setClip(recorded?.uri ?? null);
    } catch {
      setClip(null);
      setNote('The camera did not keep a clip.');
    } finally {
      setRecording(false);
    }
  };

  return (
    <Screen scrollRef={scrollRef}>
      <Stack.Screen options={{ headerShown: false, title: 'Swing check' }} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/');
        }}
        style={styles.back}
      >
        <Text style={styles.backText}>‹ Back</Text>
      </Pressable>
      <Text style={styles.kicker}>PROTOTYPE</Text>
      <Title>Swing check</Title>
      <Muted>Face-on, one phone. The clip stays on this phone. Nothing here is club speed or a score.</Muted>
          {!ageReady ? <Muted>Checking the age answer.</Muted> : !allowed ? (
        <Card>
          <Muted>Swing capture is for ages 13 and up. Answer before the camera opens.</Muted>
          <Button label="I am 13 or older" onPress={() => answerAge(true)} />
          <Button label="I am under 13" tone="ghost" onPress={() => answerAge(false)} />
          {age === false ? <Muted>This check stays closed.</Muted> : null}
        </Card>
      ) : (
        <>
          <View style={styles.stage} accessibilityLabel="Face-on outline">
            {cameraOn && !clip ? (
              <CameraView ref={cameraRef} facing="front" mode="video" style={styles.preview} />
            ) : (
              <View style={[styles.outline, body === false && styles.outlineBad, body === true && styles.outlineGood]}>
                <View style={styles.head} />
                <View style={styles.torso} />
                <View style={styles.legs} />
              </View>
            )}
            <Text style={styles.stageLabel}>Stand inside the outline. Face the phone. Full body, hat to shoes.</Text>
          </View>
          <Card>
            <Muted>Playing hand. The profile sets the start. Left mirrors the read so the lead side stays the lead side.</Muted>
            <Choice label="Right" selected={hand === 'right'} onPress={() => setHand('right')} accessibilityLabel="Right-handed" />
            <Choice label="Left" selected={hand === 'left'} onPress={() => setHand('left')} accessibilityLabel="Left-handed" />
          </Card>
          <Card>
            <Muted>{body == null ? 'Full body is checked from the clip size after a read.' : body ? 'Full body is in frame.' : 'A joint is outside the frame or too unsure.'}</Muted>
            <Muted>Frame rate is guidance only. This recorder cannot set the frame rate.</Muted>
            <Muted>{rate.note}</Muted>
            <View style={styles.rates}>
              {RATES.map((item) => (
                <Choice key={item} label={`${item}`} selected={fps === item} onPress={() => setFps(item)} accessibilityLabel={`${item} frames a second`} />
              ))}
            </View>
          </Card>
          {cameraBlocked ? <Muted>Camera access is off. Turn it on in Settings to record. A clip would stay on this phone.</Muted> : null}
          {!cameraOn && !cameraBlocked ? <Button label="Allow the camera" onPress={() => void requestPermission()} /> : null}
          {cameraOn && !clip ? (
            <Button label={recording ? 'Stop' : 'Record'} onPress={() => (recording ? cameraRef.current?.stopRecording() : void record())} />
          ) : null}
          {clip ? <Button label="Retake" tone="ghost" onPress={() => { setClip(null); setReport(null); setFrames(null); setClipSize(null); setNote(null); }} /> : null}
          <Button label="Read the clip" onPress={() => void readClip()} />
          <Button label="Try a sample" tone="ghost" onPress={trySample} />
          <View accessibilityLabel="Swing result">
            {note ? <Muted>{note}</Muted> : null}
            {trim ? <Muted>{`Estimated trim ${Math.round(trim.startMs)} ms to ${Math.round(trim.endMs)} ms.`}</Muted> : null}
            {report && !report.ok ? <Muted>{report.reason}</Muted> : null}
            {tempo != null && report?.measure ? (
              <Card>
                <Text style={[styles.num, { fontFamily: display }]}>{report.measure.tempoRatio?.toFixed(1)}</Text>
                <Muted>Estimated tempo. Backswing time divided by downswing time.</Muted>
                <Muted>{`Backswing ${Math.round(report.measure.backswingMs ?? 0)} ms. Downswing ${Math.round(report.measure.downswingMs ?? 0)} ms.`}</Muted>
              </Card>
            ) : null}
            {report?.cards.map((card) => (
              <Card key={card.id} warning>
                <Text style={styles.cardTitle}>{card.title}</Text>
                <Text style={[styles.numSmall, { fontFamily: display }]}>{card.measured.toFixed(2)}</Text>
                <Muted>Estimated, in body heights. Not yards.</Muted>
                <Muted>{`Provisional cut ${card.threshold}.`}</Muted>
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
          </View>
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
  preview: { width: 240, height: 320, borderRadius: 24, overflow: 'hidden' },
  outline: { width: 160, height: 280, borderWidth: 3, borderColor: colors.navy, borderRadius: 80, alignItems: 'center', justifyContent: 'center', gap: 8 },
  outlineGood: { borderColor: signal.go },
  outlineBad: { borderColor: colors.red },
  head: { width: 36, height: 36, borderRadius: 18, borderWidth: 3, borderColor: colors.navy },
  torso: { width: 72, height: 84, borderRadius: 20, borderWidth: 3, borderColor: colors.navy },
  legs: { width: 64, height: 72, borderTopWidth: 3, borderColor: colors.navy },
  stageLabel: { color: colors.navy, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  rates: { gap: 8, paddingRight: 88 },
  num: { color: colors.navy, fontSize: 56, lineHeight: 60 },
  numSmall: { color: colors.navy, fontSize: 40, lineHeight: 44 },
  cardTitle: { color: colors.navy, fontSize: 20, fontWeight: '800' },
});
