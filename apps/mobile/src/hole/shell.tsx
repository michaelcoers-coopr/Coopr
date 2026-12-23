import { NoteEditor } from './note-editor';
import {VoiceOptions} from '../speech/options';
import {useAutoNext} from './auto-next';
import { ShotPlanner } from './shot-planner';
import type { CourseKey } from '@coopr/course';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, font } from '@coopr/tokens';
import { useDisplayFace } from '../design/display-font';
import { useReduceMotion } from '../design/reduce-motion';
import type { Recap } from './recap';
import { liveScoreSummary, holeCellWidth } from './live-score';
import { Frost } from './frost';
import { cardNumeralStyle, changeHoleLabel, type ScoreMark, type ScoreTap, strokesForTap } from './model';

export type YardageSource = 'Card' | 'GPS' | 'Manual';

export interface HoleShellProps {
  background: ReactNode;
  plannerCourse?: CourseKey;
  pauseAdvance?: boolean;
  /** View selector. Omitted when the hole has only one plate. */
  overlay?: ReactNode | ((top: number) => ReactNode);
  terrain?: ReactNode;
  courseName: string;
  hole: number;
  par: number;
  teeName: string;
  yardage: number | null;
  yardageSource: YardageSource;
  playsLike: number | null;
  weatherLabel: string;
  weatherSource?: string;
  onWeather?: () => void;
  canEnterDistance?: boolean;
  caddieLine: string;
  caddieReason?: string;
  strategy?: ReactNode;
  scorecard?: Recap;
  strokes: number | null;
  onScore: (next: number | null, target?: number) => void;
  revision?: ScoreMark | null;
  onRevert?: () => void;
  onHome?: () => void;
  onSelectHole?: (hole: number) => void;
  onTools?: () => void;
  onPolicy?: () => void;
  onAsk?: () => void;
  onPrevious?: () => void;
  onTee?: () => void;
  onExit: () => void;
  onNext: () => void;
  nextLabel: string;
  credit?: string;
  notes?: ReactNode;
  saveFailed?: boolean;
  onRetrySave?: () => void;
}

const SOURCE: Record<YardageSource, string> = {
  Card: 'Card yards',
  GPS: 'GPS',
  Manual: 'Manual',
};

function buzz(kind: 'score' | 'undo' | 'next') {
  if (Platform.OS === 'web') return;
  const pending = kind === 'undo'
    ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
    : Haptics.impactAsync(kind === 'next' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
  void pending.catch(() => undefined);
}

/** One hole screen. The picture fills the phone. Glass is one card. The dock is four solid buttons. */
export function HoleShell(props: HoleShellProps) {
  const scope = [props.plannerCourse, props.hole, props.teeName].join('/');
  const [planning, setPlanning] = useState(false);
  const [summary, setSummary] = useState('');
  useEffect(() => { setPlanning(false); setSummary(''); }, [scope]);
  const display = useDisplayFace();
  const reduceMotion = useReduceMotion();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const compact = height < 660 || fontScale > 1.2;
  const [chipsHeight, setChipsHeight] = useState(56);
  const [bottomHeight, setBottomHeight] = useState(160);
  const [topHeight, setTopHeight] = useState(64 + insets.top);
  const [sourceHeight, setSourceHeight] = useState(0);
  const [picker, setPicker] = useState(false);
  const [editScores, setEditScores] = useState(false);
  const [scoring, setScoring] = useState<number | null>(null);
  const [correctedHole, setCorrectedHole] = useState<number | null>(null);
  const edit = props.scorecard?.rows.find(row => row.number === scoring);
  const editStrokes = edit ? edit.strokes : props.strokes;
  const canUndoCorrection = correctedHole != null && props.revision?.hole === correctedHole && !!props.onRevert;
  const [strategyOpen, setStrategyOpen] = useState(false);
  const [writing, setWriting] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  useEffect(() => { if (!notesOpen || !props.plannerCourse) setWriting(false); }, [notesOpen, props.plannerCourse]);
  const [holeOpacity, setHoleOpacity] = useState(1);
  const autoNext = useAutoNext(props.plannerCourse, props.hole, props.strokes != null,
    !!(props.pauseAdvance || props.saveFailed || planning || picker || scoring || strategyOpen || notesOpen), props.onNext);
  const scoreOnHole = useRef<number | null>(null);
  const numerals = cardNumeralStyle(display);
  const sourceLabel = SOURCE[props.yardageSource];
  const changeLabel = props.revision && props.onRevert ? changeHoleLabel(props.revision, props.hole) : null;
  const sameHoleUndo = props.revision != null && props.revision.hole === props.hole && props.onRevert != null;
  const yardSize = compact ? 64 : width >= 390 ? 96 : 80;
  const sourceTop = topHeight + chipsHeight + 6;
  const holeLine = `HOLE ${String(props.hole).padStart(2, '0')} · PAR ${props.par} · ${props.teeName.toUpperCase()}`;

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
    setStrategyOpen(false);
    setCorrectedHole(null);
    if (scoreOnHole.current === props.hole) {
      scoreOnHole.current = null;
      setScoring(props.hole);
      return;
    }
    setScoring(null);
  }, [props.hole]);

  const commit = (tap: ScoreTap | 'clear') => {
    const previous = editStrokes;
    const next = tap === 'clear' ? null : strokesForTap(previous, edit?.par ?? props.par, tap);
    if (next === previous) {
      setScoring(null);
      return;
    }
    buzz('score');
    setCorrectedHole(edit && edit.number !== props.hole ? edit.number : null);
    props.onScore(next, edit?.number ?? props.hole);
    setScoring(null);
  };

  const closeScores = () => {
    setPicker(false);
    setScoring(null);
  };

  const editMarkedHole = () => {
    if (!props.revision) return;
    if (props.revision.hole === props.hole) {
      setScoring(props.hole);
      return;
    }
    scoreOnHole.current = props.revision.hole;
    props.onSelectHole?.(props.revision.hole);
  };

  return (
    <View style={styles.root}>
      <View style={{ flex: 1, opacity: holeOpacity }} pointerEvents="none">
        {props.background}
      </View>
      {props.plannerCourse && <>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => setPlanning(true)} />
        <ShotPlanner key={scope} course={props.plannerCourse} hole={props.hole} tee={props.teeName}
          visible={planning} close={label => { setSummary(label); setPlanning(false); }} />
      </>}
      <View style={[styles.topBar, { paddingTop: insets.top }]} onLayout={(event) => setTopHeight(event.nativeEvent.layout.height)}>
        <Pressable accessibilityRole="button" accessibilityLabel="Home" onPress={props.onHome} style={styles.brand}>
          <Text style={styles.brandText}>COOPR</Text>
          <View style={styles.brandRule} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Change tee" onPress={props.onTee} style={styles.identity}>
          <Text style={styles.course}>{props.courseName.toUpperCase()}</Text>
          <Text style={styles.holeMeta}>{holeLine}</Text>
        </Pressable>
      </View>
      <View style={[styles.chips, { top: topHeight }]} pointerEvents="box-none"
        onLayout={event => setChipsHeight(event.nativeEvent.layout.height)}>
        <Pressable accessibilityRole="button" accessibilityLabel="Choose hole"
          accessibilityHint={props.scorecard ? 'View the scorecard, change holes or edit scores' : undefined}
          onPress={() => { setEditScores(false); if (props.onSelectHole) setPicker(true); }} style={styles.chip}>
          <Text style={styles.chipText}>HOLES ▾</Text>
          {props.scorecard ? <Text style={styles.chipKicker}>Scorecard</Text> : null}
        </Pressable>
        {sameHoleUndo || canUndoCorrection ? (
          <Pressable accessibilityRole="button" accessibilityLabel={canUndoCorrection ? `Undo hole ${correctedHole}` : "Undo"} onPress={() => { buzz('undo'); props.onRevert?.(); }} style={styles.chip}>
            <Text style={styles.chipText}>{canUndoCorrection ? `Undo #${correctedHole}` : "Undo"}</Text>
          </Pressable>
        ) : null}
        {changeLabel && !canUndoCorrection ? (
          <Pressable accessibilityRole="button" accessibilityLabel={changeLabel} onPress={editMarkedHole} style={styles.chip}>
            <Text style={styles.chipText}>{`Hole ${props.revision?.hole}`}</Text>
          </Pressable>
        ) : null}
        <Pressable accessibilityRole={props.onWeather ? 'button' : 'text'}
          accessibilityLabel={`${props.weatherSource ?? 'Weather'}, ${props.weatherLabel}`} disabled={!props.onWeather}
          onPress={props.onWeather} style={[styles.chip, styles.weather]}>
          <Text style={styles.chipKicker}>{props.weatherSource ?? 'Weather'}</Text>
          <Text style={styles.chipText} numberOfLines={2}>{props.weatherLabel}</Text>
        </Pressable>
      </View>
      {typeof props.overlay === 'function' ? props.overlay(sourceTop + sourceHeight + 4) : props.overlay}
      <View style={{ position: 'absolute', top: sourceTop, left: 12, right: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 8 }} pointerEvents="box-none"
        onLayout={event => setSourceHeight(event.nativeEvent.layout.height)}>
        <View style={{ flex: 1, minWidth: 0, alignItems: 'flex-start', paddingTop: 8 }} pointerEvents="none">
          {props.credit ? <Text style={styles.credit} numberOfLines={1}>{props.credit}</Text> : null}
        </View>
        {props.plannerCourse && <Pressable accessibilityRole="button" accessibilityLabel="Plan shot"
          accessibilityHint="Zoom in, move your target and check hazards"
          accessibilityValue={summary ? { text: summary } : undefined}
          onPress={() => setPlanning(true)} style={styles.planner}>
          <Text style={styles.plannerText}>{summary ? 'Edit target' : 'Plan shot'}</Text>
          <Text style={styles.plannerDetail}>{summary || 'Map & hazards'}</Text>
        </Pressable>}
        {props.terrain}
      </View>
      <View style={[styles.yard, { bottom: bottomHeight + 8 }]} pointerEvents="none">
        <View style={styles.yardScrim}>
          <Text style={[styles.yards, numerals, { fontSize: yardSize, lineHeight: yardSize }]} accessibilityLabel={props.yardage == null ? sourceLabel : `${props.yardage} ${sourceLabel}`}>
            {props.yardage == null ? '—' : String(props.yardage)}
          </Text>
          <Text style={styles.source}>{sourceLabel.toUpperCase()}</Text>
          {props.playsLike != null ? (
            <Text style={styles.plays} accessibilityLabel="Plays like">{`Plays like ${Math.round(props.playsLike)} Estimated`}</Text>
          ) : null}
        </View>
      </View>
      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 8) }]} onLayout={(event) => setBottomHeight(event.nativeEvent.layout.height)}>
        {props.saveFailed ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Retry save" onPress={props.onRetrySave} style={styles.saveWarning}>
            <Text accessibilityRole="alert" style={styles.caddieLine}>Save failed. Keep this screen open.</Text>
            <Text style={styles.dockText}>Retry save</Text>
          </Pressable>
        ) : (
        <Pressable accessibilityRole="button" accessibilityLabel="COOPR caddie" onPress={() => setStrategyOpen(true)}>
          <Frost wash="rgba(4,10,24,0.92)" style={styles.caddie}>
            <View style={styles.rule} />
            <View style={styles.caddieCopy}>
              <Text style={styles.kicker}>COOPR CADDIE</Text>
              <Text style={styles.caddieLine} numberOfLines={2}>{props.caddieLine}</Text>
              {props.caddieReason ? <Text style={styles.more} numberOfLines={compact ? 1 : 2}>{props.caddieReason}</Text> : null}
              {!compact || !props.caddieReason ? <Text style={styles.more}>{props.canEnterDistance ? 'Enter yards or see club advice' : 'View details'}</Text> : null}
            </View>
            <Text style={styles.chevron}>›</Text>
          </Frost>
        </Pressable>
        )}
        <View style={styles.dock}>
          <Pressable accessibilityRole="button" accessibilityLabel="Score" onPress={() => setScoring(props.hole)} style={[styles.dockHit, styles.scoreHit]}>
            <Text style={styles.scoreText}>{props.strokes == null ? 'SCORE' : String(props.strokes)}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Notes" onPress={() => setNotesOpen(true)} style={styles.dockHit}>
            <Text style={styles.dockText}>NOTES</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={props.nextLabel} onPress={() => { buzz('next'); props.onNext(); }} style={styles.dockHit}>
            <Text style={styles.dockText}>{props.nextLabel === 'Finish' ? 'FINISH' : 'NEXT'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Exit" onPress={props.onExit} style={styles.dockHit}>
            <Text style={styles.dockText}>EXIT</Text>
          </Pressable>
        </View>
      </View>
      {scoring || picker ? (
        <HoleDialog onClose={closeScores}>
          <View style={styles.scrim} />
          <View style={[styles.sheet, { maxHeight: height - insets.top - 8, paddingBottom: Math.max(insets.bottom, 12) }]}>
            {picker ? (
              <HolePicker
                card={props.scorecard}
                current={props.hole}
                editing={editScores}
                setEditing={setEditScores}
                onPick={(number) => {
                  setPicker(false);
                  if (editScores) setScoring(number);
                  else props.onSelectHole?.(number);
                }}
              />
            ) : (
              <ScrollView contentContainerStyle={styles.sheetBody}>
                <Text style={styles.sheetTitle}>{`Hole ${scoring} score${editStrokes == null ? '' : ` · ${editStrokes}`}`}</Text>
                <View style={styles.keys}>
                  <Key label="Birdie" onPress={() => commit('birdie')} />
                  <Key label="Par" onPress={() => commit('par')} />
                  <Key label="Bogey" onPress={() => commit('bogey')} />
                  <Key label="Lower score" text="−" onPress={() => commit('down')} />
                  <Key label="Raise score" text="+" onPress={() => commit('up')} />
                  {props.scorecard && editStrokes != null ? <Key label="Clear score" onPress={() => commit('clear')} /> : null}
                </View>
              </ScrollView>
            )}
            <Pressable accessibilityRole="button" accessibilityLabel={picker ? 'Close holes' : 'Cancel'} onPress={closeScores} style={styles.close}>
              <Text style={styles.dockText}>{picker ? 'Close' : 'Cancel'}</Text>
            </Pressable>
          </View>
        </HoleDialog>
      ) : null}
      {strategyOpen ? (
        <HoleDialog onClose={() => setStrategyOpen(false)}>
          <View style={styles.scrim} />
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>{props.canEnterDistance ? 'Club advice' : 'Round details'}</Text>
            <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets style={{ flexShrink: 1 }} contentContainerStyle={styles.sheetBody}>{props.strategy}{props.plannerCourse ? <VoiceOptions /> : null}{autoNext}</ScrollView>
            {props.onAsk ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Ask" onPress={() => { setStrategyOpen(false); props.onAsk?.(); }} style={styles.close}>
                <Text style={styles.dockText}>Ask</Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityLabel="Close strategy" onPress={() => setStrategyOpen(false)} style={styles.close}>
              <Text style={styles.dockText}>Close</Text>
            </Pressable>
          </View>
        </HoleDialog>
      ) : null}
      {notesOpen && writing && props.plannerCourse ? (
        <HoleDialog onClose={() => { /* Use Done or Discard to avoid losing a draft on Back. */ }}>
          <NoteEditor key={scope} slot={props.plannerCourse === 'auburn' ? 'auburnOpen' : 'highCedarsOpen'}
            hole={props.hole} cancel={() => setWriting(false)} />
        </HoleDialog>
      ) : notesOpen ? (
        <HoleDialog onClose={() => setNotesOpen(false)}>
          <View style={styles.scrim} />
          <View style={styles.sheet}>
            <ScrollView contentContainerStyle={styles.sheetBody}>
              {props.plannerCourse && <Pressable accessibilityRole="button" accessibilityLabel="Private note"
                onPress={() => setWriting(true)} style={styles.close}>
                <Text style={styles.dockText}>My note · Hole {props.hole}</Text>
              </Pressable>}
              {props.onPolicy ? <Pressable accessibilityRole="button" accessibilityLabel="Round advice rules" onPress={() => { setNotesOpen(false); props.onPolicy?.(); }} style={styles.close}>
                <Text style={styles.dockText}>Round advice rules</Text>
              </Pressable> : null}
              {props.onPrevious ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Previous hole" onPress={() => { setNotesOpen(false); props.onPrevious?.(); }} style={styles.close}>
                  <Text style={styles.dockText}>Previous hole</Text>
                </Pressable>
              ) : null}
              {props.onTools ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Full tools: GPS, voice, shot marks" onPress={() => { setNotesOpen(false); props.onTools?.(); }} style={styles.close}>
                  <Text style={styles.dockText}>Full tools</Text>
                </Pressable>
              ) : null}
              {props.notes}
            </ScrollView>
            <Pressable accessibilityRole="button" accessibilityLabel="Close notes" onPress={() => setNotesOpen(false)} style={styles.close}>
              <Text style={styles.dockText}>Close</Text>
            </Pressable>
          </View>
        </HoleDialog>
      ) : null}
    </View>
  );
}

function HolePicker({ card, current, editing, setEditing, onPick }: {
  card?: Recap;
  current: number;
  editing: boolean;
  setEditing: (editing: boolean) => void;
  onPick: (number: number) => void;
}) {
  const { width, fontScale } = useWindowDimensions();
  const cellWidth = holeCellWidth(width, fontScale);
  const summary = card && liveScoreSummary(card);
  const rows = card?.rows ?? Array.from({ length: 18 }, (_, index) => ({ number: index + 1, strokes: null, par: null }));
  return (
    <ScrollView contentContainerStyle={{ gap: 8 }}>
      {summary && (
        <>
          <View accessible accessibilityLabel={summary.spoken} style={styles.scoreRow}>
            {[['Scored', summary.scored], ['Gross', summary.gross], ['To par', summary.relative]].map(([title, value]) => (
              <View key={title} style={styles.metric}>
                <Text style={styles.dockText}>{title}</Text>
                <Text style={styles.metricValue}>{value}</Text>
              </View>
            ))}
          </View>
          <View style={styles.scoreRow}>
            {['Go to hole', 'Edit scores'].map((label, index) => {
              const selected = editing === (index === 1);
              return (
                <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }}
                  onPress={() => setEditing(index === 1)} style={[styles.close, styles.mode, selected && styles.scoreHit]}>
                  <Text style={selected ? styles.scoreText : styles.dockText}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}
      <View style={styles.pickerGrid}>
        {rows.map(({ number, par, strokes }) => (
          <Pressable key={number} accessibilityRole="button" accessibilityLabel={`Hole ${number}`}
            accessibilityState={{ selected: current === number }}
            accessibilityValue={par == null ? undefined : { text: `Par ${par}, ${strokes == null ? 'unscored' : strokes === 1 ? '1 stroke' : strokes + ' strokes'}` }}
            accessibilityHint={editing ? 'Edit the score without leaving your current hole' : 'Go to this hole'}
            onPress={() => onPick(number)}
            style={[styles.key, styles.cell, { width: cellWidth }, number === current && styles.currentCell]}>
            <Text style={styles.dockText}>{par == null ? number : `#${number} P${par}`}</Text>
            {par != null ? <Text style={[styles.sheetTitle, strokes != null && styles.entered]}>{strokes ?? '—'}</Text> : null}
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

function HoleDialog({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <Modal transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.modal} accessibilityViewIsModal>{children}</View>
    </Modal>
  );
}

function Key({ label, text, onPress }: { label: string; text?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.key}>
      <Text style={styles.dockText}>{text ?? label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.navy },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 4, minHeight: 56, paddingHorizontal: 16, paddingBottom: 8, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', backgroundColor: '#0B1F3A' },
  brand: { minWidth: 56, minHeight: 56, justifyContent: 'center' },
  brandText: { color: colors.white, fontFamily: font.family, fontSize: 22, fontWeight: '800', letterSpacing: 1.2 },
  brandRule: { marginTop: 4, width: 72, height: 3, backgroundColor: '#C8102E' },
  identity: { flex: 1, minHeight: 56, alignItems: 'flex-end', justifyContent: 'center', paddingLeft: 12 },
  course: { color: colors.white, fontFamily: font.family, fontSize: 13, fontWeight: '800', letterSpacing: 0.6 },
  holeMeta: { color: colors.white, fontFamily: font.family, fontSize: 12, fontWeight: '700', marginTop: 2 },
  chips: { gap: 4, position: 'absolute', left: 12, right: 12, zIndex: 4, flexDirection: 'row', justifyContent: 'space-between' },
  chip: { minWidth: 56, minHeight: 56, maxWidth: 148, flexShrink: 1, borderRadius: 16, paddingHorizontal: 10, backgroundColor: 'rgba(11,31,58,0.93)', alignItems: 'center', justifyContent: 'center' },
  weather: { minWidth: 100, paddingHorizontal: 6 },
  planner: { maxWidth: '55%', minHeight: 56, backgroundColor: '#C3F65A', paddingHorizontal: 12, paddingVertical: 6, justifyContent: 'center', borderRadius: 16 },
  plannerText: { fontFamily: font.family, fontSize: 16, color: colors.navy, fontWeight: '900', textAlign: 'center' },
  plannerDetail: { fontFamily: font.family, fontSize: 13, color: colors.navy, fontWeight: '700', textAlign: 'center' },
  chipKicker: { color: colors.white, fontFamily: font.family, fontSize: 12, fontWeight: '700' },
  chipText: { textAlign: 'center', color: colors.white, fontFamily: font.family, fontSize: 14, fontWeight: '800' },
  yard: { position: 'absolute', left: 0, right: 0, bottom: 168, zIndex: 3, alignItems: 'center' },
  yardScrim: { alignItems: 'center', paddingHorizontal: 22, paddingVertical: 8, borderRadius: 20, backgroundColor: 'rgba(4,10,24,0.88)' },
  yards: { color: colors.white, textShadowColor: 'rgba(4,10,24,0.85)', textShadowRadius: 12 },
  source: { color: '#8AC926', fontFamily: font.family, fontSize: 13, fontWeight: '800', letterSpacing: 1.4, marginTop: 2, textShadowColor: 'rgba(4,10,24,0.75)', textShadowRadius: 6 },
  plays: { color: colors.white, fontFamily: font.family, fontSize: 13, fontWeight: '700', marginTop: 2 },
  credit: { maxWidth: '100%', color: colors.white, fontFamily: font.family, fontSize: 11, lineHeight: 16, fontWeight: '700', backgroundColor: 'rgba(4,10,24,0.88)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  bottom: { position: 'absolute', left: 10, right: 10, bottom: 0, zIndex: 4, gap: 8 },
  saveWarning: { minHeight: 96, borderRadius: 16, padding: 12, gap: 8, backgroundColor: '#0B1F3A', justifyContent: 'center' },
  caddie: { minHeight: 56, borderRadius: 16, paddingVertical: 8, paddingRight: 12, paddingLeft: 0, flexDirection: 'row', alignItems: 'center' },
  rule: { width: 4, alignSelf: 'stretch', backgroundColor: '#8AC926', borderTopLeftRadius: 16, borderBottomLeftRadius: 16, marginRight: 10 },
  caddieCopy: { flex: 1 },
  kicker: { color: colors.white, fontFamily: font.family, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 },
  caddieLine: { color: colors.white, fontFamily: font.family, fontSize: 16, fontWeight: '700' },
  more: { color: colors.white, fontFamily: font.family, fontSize: 14, fontWeight: '700', marginTop: 2 },
  chevron: { color: colors.white, fontSize: 22, fontWeight: '700', marginLeft: 8 },
  dock: { flexDirection: 'row', gap: 8 },
  dockHit: { flex: 1, minHeight: 56, borderRadius: 16, backgroundColor: '#0B1F3A', alignItems: 'center', justifyContent: 'center' },
  scoreHit: { backgroundColor: '#8AC926' },
  dockText: { color: colors.white, fontFamily: font.family, fontSize: 13, fontWeight: '800' },
  scoreText: { color: '#0B1F3A', fontFamily: font.family, fontSize: 13, fontWeight: '800' },
  modal: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 50, justifyContent: 'flex-end' },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(4,10,24,0.55)' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: '#0B1F3A', padding: 12, gap: 8, maxHeight: '78%' },
  sheetTitle: { color: colors.white, fontFamily: font.family, fontSize: 16, fontWeight: '800' },
  sheetBody: { gap: 8, paddingBottom: 8, paddingRight: Platform.OS === 'web' ? 20 : 0 },
  keys: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  key: { minWidth: 56, minHeight: 56, borderRadius: 14, paddingHorizontal: 10, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  scoreRow: { flexDirection: 'row', gap: 8 },
  metric: { flex: 1, alignItems: 'center' },
  metricValue: { color: colors.white, fontFamily: font.family, fontSize: 22, fontWeight: '800' },
  mode: { flex: 1, minHeight: 46 },
  pickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  cell: { paddingHorizontal: 0, borderWidth: 2, borderColor: 'transparent', gap: 2 },
  currentCell: { borderColor: '#C3F65A' },
  entered: { color: '#C3F65A' },
  close: { minHeight: 56, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
});
