import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { readDevice, tryUpdateDevice } from '../device-store';
import { tick } from '../haptics';
import { changeNote, characters, NOTE_LIMIT, type CourseSlot } from './private-note';

export function NoteEditor({ slot, hole, cancel }: { slot: CourseSlot; hole: number; cancel: () => void }) {
  const insets = useSafeAreaInsets();
  const [round] = useState(() => readDevice()[slot]);
  const [saved, setSaved] = useState(round?.privateNotes?.[hole] ?? '');
  const [draft, setDraft] = useState(saved);
  const [remove, setRemove] = useState(false);
  const [status, setStatus] = useState('');
  const count = draft.length > 4096 ? null : characters(draft);
  const overflow = count == null || count > NOTE_LIMIT;
  function save() {
    if (!draft.trim() && saved && !remove) {
      setRemove(true);
      return;
    }
    const value = draft.trim() ? draft : '';
    const ok = tryUpdateDevice((snapshot) => {
      if (snapshot[slot]?.id !== round?.id) throw new Error('Round changed.');
      return changeNote(snapshot, slot, hole, saved, value);
    });
    if (!ok) {
      setStatus('Not saved. Your edit is here. Try again.');
      return;
    }
    setDraft(value);
    setSaved(value);
    setRemove(false);
    setStatus(value ? 'Saved on this device.' : 'Note deleted.');
    void tick();
  }
  return (
    <KeyboardAvoidingView
      style={[s.page, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.body}>
        <Text accessibilityRole="header" style={s.title}>
          Private note · Hole {hole}
        </Text>
        <Text style={s.hint}>Saved with this round. Keep a score to keep your notes after finishing.</Text>
        <TextInput
          multiline
          autoFocus
          accessibilityLabel="Private hole note"
          value={draft}
          onChangeText={(text) => {
            setDraft(text);
            setStatus('');
            setRemove(false);
          }}
          textAlignVertical="top"
          style={s.input}
        />
        <Text style={s.hint} accessibilityLiveRegion="polite">
          {count ?? 'Too long'} / {NOTE_LIMIT}{' '}
          {overflow ? 'Shorten your note.' : remove ? 'Delete this note?' : status}
        </Text>
        <Pressable
          accessibilityRole="button"
          disabled={overflow || draft === saved}
          onPress={save}
          style={[s.button, (overflow || draft === saved) && { opacity: 0.55 }]}
        >
          <Text style={s.action}>
            {remove ? 'Confirm delete' : saved && !draft.trim() ? 'Delete note' : 'Save note'}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={draft === saved ? 'Done' : 'Discard edits'}
          onPress={cancel}
          style={s.back}
        >
          <Text style={s.title}>{draft === saved ? 'Done' : 'Discard edits'}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#0B1F3A', width: '100%' },
  body: { flexGrow: 1, justifyContent: 'flex-end', padding: 18, gap: 12 },
  title: { color: 'white', fontWeight: '700', fontSize: 19 },
  hint: { color: '#C7D5E7', fontSize: 17 },
  input: {
    minHeight: 108,
    maxHeight: 180,
    backgroundColor: '#162F50',
    padding: 14,
    fontSize: 18,
    color: 'white',
    borderRadius: 16,
  },
  action: { color: '#0B1F3A', fontSize: 18, fontWeight: '800' },
  button: {
    backgroundColor: '#BCED48',
    minHeight: 56,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 16,
  },
  back: { minHeight: 56, justifyContent: 'center', alignItems: 'center' },
});
