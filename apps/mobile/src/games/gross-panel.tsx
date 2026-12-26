import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { FoursomeSave } from '@coopr/games';
import { colors, font, signal } from '@coopr/tokens';
import { grossBoard, type Correction, type GrossMark } from './gross-board';

const choices: GrossMark[] = [...Array.from({ length: 15 }, (_, i) => i + 1), 'PU'];

export function GrossPanel({ save, apply, close }: {
  save: FoursomeSave
  apply: (edit: Correction) => boolean
  close: () => void
}) {
  const insets = useSafeAreaInsets();
  const board = grossBoard(save);
  const [selected, select] = useState<string | null>(null);
  const [edit, change] = useState<Correction | null>(null);
  const [blocked, setBlocked] = useState(false);
  const back = () => { change(null); setBlocked(false); };
  const exit = edit ? back : close;
  return (
    <Modal animationType="slide" onRequestClose={exit}>
      <View style={[s.screen, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
        <View style={s.row}>
          <Text accessibilityRole="header" style={[s.title, s.fill]}>{edit ? 'Correct score' : 'Gross scores'}</Text>
          <Pressable accessibilityRole="button" onPress={exit} style={s.button}>
            <Text style={s.bold}>{edit ? 'Cancel' : 'Done'}</Text>
          </Pressable>
        </View>
        {edit ? (
          <ScrollView key="editor" contentContainerStyle={s.stack}>
            <Text style={s.bold}>{board.players.find(player => player.id === edit.playerId)?.name} · Hole {edit.hole}</Text>
            <Text style={s.body}>Saved {edit.before ?? '—'}   →   New {edit.after ?? '—'}</Text>
            <View style={[s.row, { flexWrap: 'wrap' }]}>
              {choices.map(value => (
                <Pressable key={value} accessibilityRole="button" accessibilityLabel={value === 'PU' ? 'Pickup' : value + ' strokes'}
                  accessibilityState={{ selected: edit.after === value }} style={[s.button, edit.after === value && s.selected]}
                  onPress={() => change({ ...edit, after: value })}>
                  <Text style={s.bold}>{value}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={s.body}>PU means pickup. It leaves this player unranked.</Text>
            {blocked && <Text accessibilityRole="alert" style={s.bold}>The score changed. Cancel and check the open hole before editing.</Text>}
            <Pressable accessibilityRole="button" disabled={edit.before === edit.after}
              style={[s.button, { backgroundColor: signal.go, opacity: edit.before === edit.after ? 0.5 : 1 }]}
              onPress={() => { if (apply(edit)) back(); else setBlocked(true); }}>
              <Text style={[s.bold, { color: colors.navy }]}>Save correction</Text>
            </Pressable>
          </ScrollView>
        ) : (
          <ScrollView key="board" contentContainerStyle={s.stack}>
            <Text style={s.body}>{save.courseName} · This device only</Text>
            {!board.logged ? <Text style={s.bold}>Log the first hole to see the standings.</Text> : <>
              <Text style={s.bold}>Provisional · {board.logged} of {save.holes.length} holes logged</Text>
              {!board.parKnown && <Text style={s.body}>Missing par. Rankings are unavailable.</Text>}
              <Text style={s.body}>Tap a player, then a hole to correct a score.</Text>
              {board.players.map(player => {
                const expanded = selected === player.id;
                const delta = player.delta;
                return (
                  <View key={player.id} style={s.card}>
                    <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
                      style={[s.row, { minHeight: 56 }]} onPress={() => select(expanded ? null : player.id)}>
                      <Text style={s.title}>{player.rank ?? '—'}</Text>
                      <View style={s.fill}>
                        <Text style={s.bold}>{player.name}</Text>
                        <Text style={s.body}>{player.completed === board.logged
                          ? player.gross + ' strokes'
                          : 'Incomplete · ' + player.completed + '/' + board.logged + ' scored'}</Text>
                      </View>
                      <Text style={s.title}>{delta == null ? '—' : delta === 0 ? 'E' : delta > 0 ? '+' + delta : delta}</Text>
                      <Text style={s.bold}>{expanded ? '−' : '+'}</Text>
                    </Pressable>
                    {expanded && <View style={[s.row, { flexWrap: 'wrap' }]}>
                      {player.cells.map(({ hole, mark }) => (
                        <Pressable key={hole} accessibilityRole="button" style={s.button}
                          accessibilityLabel={'Edit ' + player.name + ' hole ' + hole + ', ' + (mark ?? 'missing')}
                          onPress={() => change({ playerId: player.id, hole, before: mark, after: mark })}>
                          <Text style={s.body}>H{hole}</Text>
                          <Text style={s.bold}>{mark ?? '—'}</Text>
                        </Pressable>
                      ))}
                    </View>}
                  </View>
                );
              })}
              <Text style={s.body}>Gross strokes vs. par. E means even. Pickups and missing scores leave a player unranked.</Text>
            </>}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 16, backgroundColor: colors.navy },
  fill: { flex: 1 },
  stack: { paddingVertical: 16, gap: 12 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  card: { backgroundColor: '#102848', borderRadius: 16, padding: 12, gap: 10 },
  button: { backgroundColor: '#173154', minWidth: 56, minHeight: 56, paddingHorizontal: 10, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  selected: { borderColor: signal.go, borderWidth: 2 },
  body: { color: colors.white, fontFamily: font.family, fontSize: 15 },
  bold: { color: colors.white, fontFamily: font.family, fontSize: 17, fontWeight: '700' },
  title: { color: signal.go, fontFamily: font.family, fontSize: 23, fontWeight: '800' },
});
