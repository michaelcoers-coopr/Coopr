import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { drawerStops, moveDrawer, snapDrawer, type DrawerStop } from '@coopr/course';
import { colors, font } from '@coopr/tokens';
import { useDisplayFace } from '../design/display-font';
import { useReduceMotion } from '../design/reduce-motion';
import { Frost } from './frost';
import { cardNumeralStyle, changeHoleLabel, scoreChipTap, type ScoreMark, type ScoreTap, strokesForTap } from './model';

export interface HoleShellProps {
  background: ReactNode;
  /** Drawn over the hole. Must not take taps. */
  overlay?: ReactNode;
  hole: number;
  par: number;
  /** Yardage to the pin. Null when the card has no number. */
  yardage: number | null;
  corner?: ReactNode;
  strokes: number | null;
  onScore: (next: number | null) => void;
  /** Last score, including after the player has walked on. */
  revision?: ScoreMark | null;
  onRevert?: () => void;
  onHome?: () => void;
  onSelectHole?: (hole: number) => void;
  onTools?: () => void;
  onPrevious?: () => void;
  onTee?: () => void;
  onExit: () => void;
  onNext: () => void;
  nextLabel: string;
  notes: ReactNode;
}

const UNDO_MS = 5000;

function buzz(kind: 'score' | 'undo' | 'next') {
  if (Platform.OS === 'web') return;
  const pending = kind === 'undo'
    ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
    : Haptics.impactAsync(kind === 'next' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
  void pending.catch(() => undefined);
}

/** One hole screen for every course. The picture is the screen. Numbers sit on glass. Notes stay in the drawer. */
export function HoleShell(props: HoleShellProps) {
  const display = useDisplayFace();
  const reduceMotion = useReduceMotion();
  const [picker, setPicker] = useState(false);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [drawer, setDrawer] = useState<DrawerStop>('peek');
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const [toastOn, setToastOn] = useState(false);
  const [holeOpacity, setHoleOpacity] = useState(1);
  const dragStart = useRef(0);
  const peekNeed = height < 700 ? 160 : 220;
  const stops = drawerStops(height, peekNeed);
  const shown = dragHeight ?? stops[drawer];
  const shownRef = useRef(shown);
  const stopsRef = useRef(stops);
  shownRef.current = shown;
  stopsRef.current = stops;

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
    if (!props.revision || props.revision.hole !== props.hole) {
      setToastOn(false);
      return;
    }
    setToastOn(true);
    const id = setTimeout(() => setToastOn(false), UNDO_MS);
    return () => clearTimeout(id);
  }, [props.revision, props.hole]);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        dragStart.current = shownRef.current;
      },
      onPanResponderMove: (_, gesture) => {
        const next = Math.min(stopsRef.current.full, Math.max(stopsRef.current.peek, dragStart.current - gesture.dy));
        setDragHeight(next);
      },
      onPanResponderRelease: (_, gesture) => {
        setDrawer(snapDrawer(dragStart.current - gesture.dy - gesture.vy * 140, stopsRef.current));
        setDragHeight(null);
      },
      onPanResponderTerminate: () => setDragHeight(null),
    }),
  ).current;

  const commit = (tap: ScoreTap) => {
    const previous = props.strokes;
    const next = strokesForTap(previous, props.par, tap);
    if (next === previous) return;
    buzz('score');
    props.onScore(next);
  };

  const changeLabel = props.revision && props.onRevert ? changeHoleLabel(props.revision, props.hole) : null;
  const numerals = cardNumeralStyle(display);

  return (
    <View style={styles.root}>
      <View style={{ flex: 1, opacity: holeOpacity }}>
        {props.background}
        {props.overlay}
      </View>
      <View style={[styles.topRow, { top: insets.top + 8 }]}>
        {props.onHome ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Home" onPress={props.onHome} style={styles.topHit}>
            <Text style={styles.topHitText}>Home</Text>
          </Pressable>
        ) : null}
        <Frost style={styles.card}>
          {props.onSelectHole ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Choose hole" onPress={() => setPicker(true)} style={styles.holeHit}>
              <Text style={[styles.hole, numerals]}>{props.hole}</Text>
            </Pressable>
          ) : (
            <Text style={[styles.hole, numerals]}>{props.hole}</Text>
          )}
          <View style={styles.cardCopy}>
            <Text style={styles.meta} numberOfLines={1}>{`PAR ${props.par}`}</Text>
            <Text style={[styles.yards, numerals]} numberOfLines={1}>{props.yardage == null ? '—' : String(props.yardage)}</Text>
          </View>
        </Frost>
        {props.onPrevious ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Previous hole" onPress={props.onPrevious} style={styles.topHit}>
            <Text style={styles.topHitText}>Prev</Text>
          </Pressable>
        ) : null}
        {props.onTee ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Change tee" onPress={props.onTee} style={styles.topHit}>
            <Text style={styles.topHitText}>Tee</Text>
          </Pressable>
        ) : null}
      </View>
      {props.corner}
      <Pressable accessibilityRole="button" accessibilityLabel="Ask" onPress={() => setDrawer('half')} style={[styles.ask, { top: insets.top + 136 }]}>
        <Text style={styles.topHitText}>Ask</Text>
      </Pressable>
      {props.onTools ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Full tools: GPS, voice, shot marks" onPress={props.onTools} style={[styles.ask, { top: insets.top + 200 }]}>
          <Text style={styles.topHitText}>Tools</Text>
        </Pressable>
      ) : null}
      {toastOn && props.onRevert ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Undo" onPress={() => { buzz('undo'); props.onRevert?.(); }} style={[styles.toast, { top: insets.top + 72 }]}>
          <Text style={styles.toastText}>Undo</Text>
        </Pressable>
      ) : null}
      {changeLabel && props.onRevert ? (
        <Pressable accessibilityRole="button" accessibilityLabel={changeLabel} onPress={() => { buzz('undo'); props.onRevert?.(); }} style={[styles.change, { top: insets.top + 72 }]}>
          <Text style={styles.toastText}>{changeLabel}</Text>
        </Pressable>
      ) : null}
      <View style={[styles.drawer, { height: shown, bottom: Math.max(insets.bottom, 0) }]}>
        <View {...pan.panHandlers} accessibilityLabel="Drag notes">
          <View style={styles.handleHit}><View style={styles.handle} /></View>
        </View>
        {drawer !== 'peek' ? <ScrollView style={styles.notes} contentContainerStyle={styles.notesBody}>{props.notes}</ScrollView> : null}
        <View style={styles.row}>
          <Tap label="Birdie" onPress={() => commit('birdie')} />
          <Tap label="Par" onPress={() => commit('par')} />
          <Tap label="Bogey" onPress={() => commit('bogey')} />
          <Tap label="Lower score" text="−" onPress={() => commit('down')} />
          <Tap label="Raise score" text="+" onPress={() => commit('up')} />
        </View>
        <View style={styles.row}>
          <Tap label="Exit" onPress={props.onExit} />
          <Tap label="Score" text={props.strokes == null ? 'Score' : String(props.strokes)} accent face={display} onPress={() => { scoreChipTap(props.strokes, props.par); }} />
          <Tap label={props.nextLabel} text={props.nextLabel === 'Finish' ? 'Finish' : 'Next'} onPress={() => { buzz('next'); props.onNext(); }} />
          {drawer === 'peek' ? <Tap label="More notes" text="Notes" onPress={() => setDrawer('half')} /> : <Tap label="Fewer notes" text="Less" onPress={() => setDrawer((value) => moveDrawer(value, 'collapse'))} />}
        </View>
      </View>
      {picker && props.onSelectHole ? (
        <View style={styles.pickerScrim}>
          <View style={styles.picker}>
            {Array.from({ length: 18 }, (_, index) => index + 1).map((number) => (
              <Pressable
                key={number}
                accessibilityRole="button"
                accessibilityLabel={`Hole ${number}`}
                onPress={() => {
                  props.onSelectHole?.(number);
                  setPicker(false);
                }}
                style={styles.pickerHit}
              >
                <Text style={styles.pickerText}>{number}</Text>
              </Pressable>
            ))}
            <Pressable accessibilityRole="button" accessibilityLabel="Close holes" onPress={() => setPicker(false)} style={styles.pickerClose}>
              <Text style={styles.pickerText}>Close</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Tap({ label, text, onPress, accent, face }: { label: string; text?: string; onPress: () => void; accent?: boolean; face?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.hit, accent && styles.hitAccent]}>
      <Text style={[styles.hitText, accent && styles.hitTextAccent, face ? { fontFamily: face, fontSize: 22 } : null]} numberOfLines={1}>{text ?? label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.navy, overflow: 'hidden' },
  topRow: { position: 'absolute', left: 10, right: 10, minHeight: 56, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, zIndex: 5 },
  card: { flexGrow: 1, flexBasis: 220, minWidth: 220, height: 56, borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10 },
  cardCopy: { flexGrow: 1, flexShrink: 0 },
  topHit: { width: 56, height: 56, borderRadius: 14, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  topHitText: { color: colors.white, fontFamily: font.family, fontSize: 12, fontWeight: '800' },
  hole: { fontSize: 40, lineHeight: 40 },
  holeHit: { minWidth: 56, minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  pickerScrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(11,31,58,0.45)', justifyContent: 'flex-end' },
  picker: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, backgroundColor: 'rgba(255,255,255,0.96)', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16 },
  pickerHit: { width: 56, height: 56, borderRadius: 14, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  pickerClose: { minHeight: 56, minWidth: 120, borderRadius: 14, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  pickerText: { color: colors.white, fontFamily: font.family, fontSize: 16, fontWeight: '800' },
  meta: { color: colors.white, fontFamily: font.family, fontSize: 12, fontWeight: '800', letterSpacing: 0.6 },
  yards: { color: colors.white, fontSize: 36, lineHeight: 36 },
  ask: { position: 'absolute', left: 10, width: 56, height: 56, borderRadius: 16, backgroundColor: 'rgba(11,31,58,0.92)', alignItems: 'center', justifyContent: 'center', zIndex: 5 },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    minHeight: 56,
    minWidth: 88,
    paddingHorizontal: 18,
    borderRadius: 16,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastText: { color: colors.white, fontFamily: font.family, fontSize: 14, fontWeight: '800' },
  change: {
    position: 'absolute',
    left: 10,
    maxWidth: '70%',
    minHeight: 56,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  drawer: {
    position: 'absolute',
    left: 0,
    right: 0,
    backgroundColor: 'rgba(11,31,58,0.92)',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    overflow: 'hidden',
  },
  handleHit: { minHeight: 22, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 42, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.45)' },
  notes: { flexGrow: 1, flexShrink: 1, minHeight: 0 },
  notesBody: { paddingHorizontal: 14, paddingBottom: 8 },
  row: { flexDirection: 'row', gap: 6, paddingHorizontal: 8, paddingBottom: 6 },
  hit: { flex: 1, minHeight: 56, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  hitAccent: { backgroundColor: '#8AC926' },
  hitText: { color: colors.white, fontFamily: font.family, fontSize: 12, fontWeight: '800' },
  hitTextAccent: { color: colors.navy },
});
