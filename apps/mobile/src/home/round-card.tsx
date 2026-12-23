import { useActiveAdvicePolicy } from '../round-policy';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@coopr/tokens';
import type { StoredRound } from '../analysis/from-round';
import { formatToPar, roundRow } from '../analysis/home-rounds';
import { scorecardSummary, scorecardNines } from './history';

function relative(value: number | null) {
  if (value == null) return '';
  return value === 0 ? ' · Even par' : ` · ${formatToPar(value)} to par`;
}

export function RoundCard({ round, dark }: { round: StoredRound; dark?: boolean }) {
  const [open, setOpen] = useState(false);
  const row = roundRow(round);
  const total = scorecardSummary(round.holes.slice(0, 18));
  const score = row.kept ? `${row.gross} strokes` : `${total.count} of 18 scored`;
  const detail = row.toPar == null ? score : `${score} · ${formatToPar(row.toPar)}`;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View scorecard, ${row.courseName}, ${row.playedOn}, ${detail}`}
        onPress={() => setOpen(true)}
        style={[s.row, dark && { borderColor: '#294663' }]}
      >
        <View style={s.copy}>
          <Text style={[s.bold, dark && s.white]}>{row.courseName}</Text>
          <Text style={[s.meta, dark && { color: '#ADC1D7' }]}>
            {row.playedOn} · {detail}
          </Text>
        </View>
        <Text style={[s.arrow, dark && s.white]}>›</Text>
      </Pressable>
      {open && <Scorecard round={round} close={() => setOpen(false)} />}
    </>
  );
}

function Scorecard({ round, close }: { round: StoredRound; close: () => void }) {
  const insets = useSafeAreaInsets();
  const nines = scorecardNines(round);
  const showNotes = useActiveAdvicePolicy().mode === 'practice';
  const [selected, setSelected] = useState(0);
  const nine = nines[selected];
  const total = scorecardSummary(round.holes.slice(0, 18));
  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <View style={[s.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={s.bar}>
          <Text accessibilityRole="header" style={s.title}>
            Scorecard
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close scorecard"
            style={s.close}
            onPress={close}
          >
            <Text style={s.bold}>Close</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={s.scroll} key={selected}>
          <View style={s.hero}>
            <Text style={s.date}>{round.playedOn}</Text>
            <Text style={[s.title, s.white]}>{round.courseName || 'Round'}</Text>
            <Text style={s.score}>{total.gross == null ? 'No scores' : `${total.gross} strokes`}</Text>
            <Text style={s.date}>
              {total.count} of 18 scored{relative(total.versus)}
            </Text>
          </View>
          {showNotes && Object.entries(round.privateNotes ?? {}).map(([hole, text]) => (
            <View key={hole} style={{ padding: 12 }}>
              <Text style={s.bold}>Private note · Hole {hole}</Text>
              <Text selectable style={s.meta}>{text}</Text>
            </View>
          ))}
          {nine && (
            <>
              <View style={s.tabs}>
                {nines.map((part, i) => (
                  <Pressable
                    key={part.title}
                    accessibilityRole="button"
                    accessibilityLabel={part.title}
                    accessibilityValue={{ text: part.count === 9 ? `${part.gross} strokes` : `${part.count} of 9 scored` }}
                    accessibilityState={{ selected: selected === i }}
                    onPress={() => setSelected(i)}
                    style={[s.tab, selected === i && s.active]}
                  >
                    <Text style={[s.bold, selected === i && s.white]}>{part.title}</Text>
                    <Text style={[s.meta, selected === i && s.white]}>
                      {part.count === 9 ? `${part.gross} strokes` : `${part.count} of 9 scored`}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <View style={s.table}>
                <View style={s.line}>
                  {['Hole', 'Par', 'Score', '+ / −'].map((label) => (
                    <Text key={label} style={[s.cell, s.head]}>
                      {label}
                    </Text>
                  ))}
                </View>
                {nine.rows.map((h) => {
                  const v = h.strokes != null && h.par != null ? formatToPar(h.strokes - h.par) : '—';
                  const extra = [
                    h.putts != null && `Putts ${h.putts}`,
                    h.penalties != null && `Penalties ${h.penalties}`,
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <View
                      key={h.number}
                      accessible
                      accessibilityLabel={`Hole ${h.number}, par ${h.par ?? 'unknown'}, score ${h.strokes ?? 'blank'}, ${extra}`}
                      style={s.entry}
                    >
                      <View style={s.line}>
                        {[h.number, h.par, h.strokes, v].map((value, i) => (
                          <Text key={i} style={[s.cell, i === 2 && s.bold]}>
                            {value ?? '—'}
                          </Text>
                        ))}
                      </View>
                      {!!extra && <Text style={s.extra}>{extra}</Text>}
                    </View>
                  );
                })}
              </View>
              <Text style={s.bold}>
                {nine.title} · {nine.gross == null ? 'No scores' : `${nine.gross} strokes`}
                {relative(nine.versus)}
              </Text>
              <Text style={s.meta}>Only scored holes count. A dash means the value wasn’t recorded.</Text>
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderTopWidth: 1,
    borderColor: colors.line,
    minHeight: 64,
    paddingVertical: 12,
  },
  copy: { flex: 1, gap: 3 },
  bold: { fontWeight: '700', fontSize: 16, color: colors.navy },
  meta: { color: colors.muted, fontSize: 15 },
  arrow: { fontSize: 26, color: colors.navy },
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 16 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 64 },
  title: { fontSize: 22, fontWeight: '800', color: colors.navy, flexShrink: 1 },
  close: { minHeight: 48, minWidth: 56, alignItems: 'center', justifyContent: 'center' },
  scroll: { gap: 12, paddingBottom: 24 },
  hero: { padding: 18, borderRadius: 20, backgroundColor: colors.navy, gap: 4 },
  date: { color: colors.white, fontSize: 15 },
  score: { color: colors.white, fontSize: 30, fontWeight: '800', marginTop: 8 },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, padding: 10, borderRadius: 16, alignItems: 'center', gap: 3, backgroundColor: colors.white },
  active: { backgroundColor: colors.navy },
  white: { color: colors.white },
  table: { borderRadius: 16, backgroundColor: colors.white },
  entry: { borderTopWidth: 1, borderColor: colors.line },
  line: { flexDirection: 'row', alignItems: 'center', minHeight: 38, paddingVertical: 6 },
  cell: { flex: 1, textAlign: 'center', fontSize: 16, fontVariant: ['tabular-nums'], color: colors.navy },
  head: { fontSize: 14, color: colors.muted, fontWeight: '700' },
  extra: { color: colors.muted, fontSize: 14, textAlign: 'center', paddingBottom: 8 },
});
