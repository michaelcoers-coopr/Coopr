import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, font } from '@coopr/tokens';
import { useDisplayFace } from '../design/display-font';
import { useReduceMotion } from '../design/reduce-motion';
import { Frost } from './frost';
import { cardNumeralStyle, changeHoleLabel, type ScoreMark, type ScoreTap, strokesForTap } from './model';

export type YardageSource = 'Card' | 'GPS' | 'Manual';
export type HoleView = 'cinematic' | 'tactical';

export interface HoleShellProps {
  background: ReactNode;
  courseName: string;
  hole: number;
  par: number;
  teeName: string;
  yardage: number | null;
  yardageSource: YardageSource;
  playsLike: number | null;
  front: number | null;
  back: number | null;
  weatherLabel: string;
  onWeather?: () => void;
  caddieLine: string;
  strategy?: ReactNode;
  strokes: number | null;
  onScore: (next: number | null) => void;
  revision?: ScoreMark | null;
  onRevert?: () => void;
  onHome?: () => void;
  onSelectHole?: (hole: number) => void;
  onTools?: () => void;
  onAsk?: () => void;
  onPrevious?: () => void;
  onTee?: () => void;
  onExit: () => void;
  onNext: () => void;
  nextLabel: string;
  view: HoleView;
  onView: (view: HoleView) => void;
  credit?: string;
  notes?: ReactNode;
}

function buzz(kind: 'score' | 'undo' | 'next') {
  if (Platform.OS === 'web') return;
  const pending = kind === 'undo'
    ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
    : Haptics.impactAsync(kind === 'next' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
  void pending.catch(() => undefined);
}

const SOURCE_LABEL: Record<YardageSource, string> = {
  Card: 'Card yards',
  GPS: 'GPS',
  Manual: 'Manual',
};

/** Caddie's Eye hole screen. The picture is the screen. Glass is thin. The dock is one row. */
export function HoleShell(props: HoleShellProps) {
  const display = useDisplayFace();
  const reduceMotion = useReduceMotion();
  const insets = useSafeAreaInsets();
  const [picker, setPicker] = useState(false);
  const [scoring, setScoring] = useState(false);
  const [strategyOpen, setStrategyOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [holeOpacity, setHoleOpacity] = useState(1);
  const numerals = cardNumeralStyle(display);
  const sourceLabel = SOURCE_LABEL[props.yardageSource];
  const changeLabel = props.revision && props.onRevert ? changeHoleLabel(props.revision, props.hole) : null;
  const sameHoleUndo = props.revision != null && props.revision.hole === props.hole && props.onRevert != null;

  useEffect(() => {
    if (reduceMotion) {
      setHoleOpacity(1);
      return;
    }
    setHoleOpacity(0.45);
    const id = setTimeout(() => setHoleOpacity(1), 160);
    return () => clearTimeout(id);
  }, [props.hole, reduceMotion]);

  useEffect(() => {
    setScoring(false);
    setStrategyOpen(false);
  }, [props.hole]);

  const commit = (tap: ScoreTap) => {
    const previous = props.strokes;
    const next = strokesForTap(previous, props.par, tap);
    if (next === previous) return;
    buzz('score');
    props.onScore(next);
    setScoring(false);
  };

  return (
    <View style={styles.root}>
      <View style={{ flex: 1, opacity: holeOpacity }} pointerEvents="none">
        {props.background}
      </View>
      <View style={[styles.headerWrap, { top: insets.top + 8 }]} pointerEvents="box-none">
        <Frost style={styles.header}>
          <View style={styles.headerRow}>
            {props.onHome ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Home" onPress={props.onHome} style={styles.word}>
                <Text style={styles.wordText}>COOPR</Text>
              </Pressable>
            ) : <Text style={styles.wordText}>COOPR</Text>}
            <Text style={styles.course} numberOfLines={1}>{props.courseName}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Apple Weather" onPress={props.onWeather} style={styles.weather}>
              <Text style={styles.weatherText} numberOfLines={1}>{props.weatherLabel}</Text>
            </Pressable>
          </View>
          <View style={styles.headerRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="Choose hole" onPress={() => props.onSelectHole && setPicker(true)} style={styles.hit}>
              <Text style={[styles.holeNum, numerals]}>{props.hole}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Change tee" onPress={props.onTee} style={styles.tee}>
              <Text style={styles.teeText} numberOfLines={1}>{`PAR ${props.par} · ${props.teeName.toUpperCase()} TEES`}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Previous hole" onPress={props.onPrevious} style={styles.hit}>
              <Text style={styles.hitText}>Prev</Text>
            </Pressable>
          </View>
          <View style={styles.headerRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="Caddie's Eye" accessibilityState={{ selected: props.view === 'cinematic' }} onPress={() => props.onView('cinematic')} style={[styles.hit, styles.grow, props.view === 'cinematic' && styles.on]}>
              <Text style={styles.hitText}>Eye</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Tactical" accessibilityState={{ selected: props.view === 'tactical' }} onPress={() => props.onView('tactical')} style={[styles.hit, styles.grow, props.view === 'tactical' && styles.on]}>
              <Text style={styles.hitText}>Tactical</Text>
            </Pressable>
            {props.onTools ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Full tools: GPS, voice, shot marks" onPress={props.onTools} style={[styles.hit, styles.grow]}>
                <Text style={styles.hitText}>Tools</Text>
              </Pressable>
            ) : null}
          </View>
        </Frost>
      </View>
      <View style={[styles.yardWrap, { top: insets.top + 196 }]} pointerEvents="none">
        <Frost style={styles.yard}>
          <Text style={[styles.yards, numerals]} accessibilityLabel={props.yardage == null ? sourceLabel : `${props.yardage} ${sourceLabel}`}>{props.yardage == null ? '—' : String(props.yardage)}</Text>
          <Text style={styles.source}>{sourceLabel.toUpperCase()}</Text>
          {props.playsLike != null ? <Text style={styles.sub} accessibilityLabel="Plays like">{`Plays like ${props.playsLike}`}</Text> : null}
          {props.front != null || props.back != null ? (
            <Text style={styles.sub}>{`${props.front == null ? '' : `Front ${props.front}`}${props.front != null && props.back != null ? ' · ' : ''}${props.back == null ? '' : `Back ${props.back}`} Estimated`}</Text>
          ) : null}
        </Frost>
      </View>
      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 8) }]} pointerEvents="box-none">
        <Pressable accessibilityRole="button" accessibilityLabel="COOPR caddie" onPress={() => setStrategyOpen((value) => !value)} style={styles.caddieHit}>
          <Frost style={styles.caddie}>
            <Text style={styles.kicker}>COOPR CADDIE</Text>
            <Text style={styles.caddieLine} numberOfLines={3}>{props.caddieLine}</Text>
          </Frost>
        </Pressable>
        {strategyOpen ? (
          <Frost style={styles.strategy}>
            {props.strategy}
            {props.onAsk ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Ask" onPress={props.onAsk} style={styles.hit}>
                <Text style={styles.hitText}>Ask</Text>
              </Pressable>
            ) : null}
          </Frost>
        ) : null}
        {scoring ? (
          <View style={styles.dock}>
            <Tap label="Birdie" onPress={() => commit('birdie')} />
            <Tap label="Par" onPress={() => commit('par')} />
            <Tap label="Bogey" onPress={() => commit('bogey')} />
            <Tap label="Lower score" text="−" onPress={() => commit('down')} />
            <Tap label="Raise score" text="+" onPress={() => commit('up')} />
          </View>
        ) : (
          <View style={styles.dock}>
            <Tap label="Score" text={props.strokes == null ? 'Score' : String(props.strokes)} onPress={() => setScoring(true)} accent={props.strokes != null} face={props.strokes != null ? display : undefined} />
            <Tap label="Notes" onPress={() => setNotesOpen(true)} />
            {sameHoleUndo ? <Tap label="Undo" onPress={() => { buzz('undo'); props.onRevert?.(); }} /> : null}
            {changeLabel ? <Tap label={changeLabel} text={`Hole ${props.revision?.hole}`} onPress={() => { buzz('undo'); props.onRevert?.(); }} /> : null}
            <Tap label={props.nextLabel} text={props.nextLabel === 'Finish' ? 'Finish' : 'Next'} onPress={() => { buzz('next'); props.onNext(); }} />
            <Tap label="Exit" onPress={props.onExit} />
          </View>
        )}
      </View>
      {notesOpen ? (
        <View style={styles.modal} accessibilityViewIsModal>
          <Pressable accessibilityRole="button" accessibilityLabel="Close notes" onPress={() => setNotesOpen(false)} style={styles.scrim} />
          <View style={styles.sheet}>
            <ScrollView contentContainerStyle={styles.sheetBody}>
              {props.credit ? <Text style={styles.credit} numberOfLines={1}>{props.credit}</Text> : null}
              {props.notes}
            </ScrollView>
            <Pressable accessibilityRole="button" accessibilityLabel="Close notes" onPress={() => setNotesOpen(false)} style={styles.hit}>
              <Text style={styles.hitText}>Close</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {picker && props.onSelectHole ? (
        <View style={styles.modal} accessibilityViewIsModal>
          <Pressable accessibilityRole="button" accessibilityLabel="Close holes" onPress={() => setPicker(false)} style={styles.scrim} />
          <View style={styles.sheet}>
            <View style={styles.pickerGrid}>
              {Array.from({ length: 18 }, (_, index) => index + 1).map((number) => (
                <Pressable
                  key={number}
                  accessibilityRole="button"
                  accessibilityLabel={`Hole ${number}`}
                  onPress={() => {
                    props.onSelectHole?.(number);
                    setPicker(false);
                  }}
                  style={styles.hit}
                >
                  <Text style={styles.hitText}>{number}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Tap({ label, text, onPress, accent, face }: { label: string; text?: string; onPress: () => void; accent?: boolean; face?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.hit, styles.grow, accent && styles.accent]}>
      <Text style={[styles.hitText, accent && styles.accentText, face ? { fontFamily: face, fontSize: 22 } : null]} numberOfLines={1}>{text ?? label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.navy },
  headerWrap: { position: 'absolute', left: 10, right: 10, zIndex: 4 },
  header: { borderRadius: 20, padding: 8, gap: 6 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  word: { minWidth: 56, minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  wordText: { color: colors.white, fontFamily: font.family, fontSize: 13, fontWeight: '800', letterSpacing: 1.4 },
  course: { flex: 1, color: colors.white, fontFamily: font.family, fontSize: 15, fontWeight: '700' },
  weather: { minWidth: 56, minHeight: 56, maxWidth: 88, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  weatherText: { color: colors.white, fontFamily: font.family, fontSize: 13, fontWeight: '800' },
  tee: { flex: 1, minHeight: 56, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  teeText: { color: colors.white, fontFamily: font.family, fontSize: 12, fontWeight: '800' },
  holeNum: { fontSize: 28, lineHeight: 30 },
  yardWrap: { position: 'absolute', left: 10, zIndex: 3 },
  yard: { borderRadius: 20, paddingHorizontal: 16, paddingVertical: 8, minWidth: 148 },
  yards: { fontSize: 72, lineHeight: 74 },
  source: { color: '#8AC926', fontFamily: font.family, fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  sub: { color: colors.white, fontFamily: font.family, fontSize: 13, fontWeight: '700', marginTop: 2 },
  bottom: { position: 'absolute', left: 8, right: 8, bottom: 0, zIndex: 4, gap: 6 },
  caddieHit: { minHeight: 56 },
  caddie: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, minHeight: 56, justifyContent: 'center' },
  kicker: { color: 'rgba(255,255,255,0.72)', fontFamily: font.family, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  caddieLine: { color: colors.white, fontFamily: font.family, fontSize: 15, fontWeight: '700' },
  strategy: { borderRadius: 18, padding: 10, gap: 8 },
  dock: { flexDirection: 'row', gap: 6 },
  hit: { minWidth: 56, minHeight: 56, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, backgroundColor: 'rgba(255,255,255,0.08)' },
  grow: { flex: 1 },
  on: { borderWidth: 2, borderColor: '#8AC926' },
  accent: { backgroundColor: '#8AC926' },
  hitText: { color: colors.white, fontFamily: font.family, fontSize: 12, fontWeight: '800' },
  accentText: { color: colors.navy },
  modal: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 50, justifyContent: 'flex-end' },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(4,10,24,0.55)' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: 'rgba(11,31,58,0.96)', padding: 12, gap: 8, maxHeight: '80%' },
  sheetBody: { paddingBottom: 12, gap: 6 },
  pickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  credit: { color: 'rgba(255,255,255,0.72)', fontFamily: font.family, fontSize: 11, lineHeight: 14, fontWeight: '700' },
});
