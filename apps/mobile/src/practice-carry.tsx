import { useState } from 'react';
import { Pressable, Text, TextInput, View, StyleSheet } from 'react-native';
import { useLocalStore } from './local-store';

export function PracticeCarry({ suggested }: { suggested?: string | null }) {
  const store = useLocalStore();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [yards, setYards] = useState('');
  const [note, setNote] = useState('');
  const valid = name.trim() && /^\d{1,3}(?:\.\d{1,2})?$/.test(yards) && Number(yards) > 0 && Number(yards) <= 500;
  function save() {
    if (!valid) return;
    const error = store.recordCarry(name.trim(), Number(yards));
    if (error) {
      setNote(error);
      return;
    }
    setNote(name.trim() + ' · ' + yards + ' yd carry recorded');
    setYards('');
    setOpen(false);
  }
  return (
    <View style={{ gap: 8 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={s.button}
        onPress={() => {
          setOpen(!open);
          setNote('');
        }}
      >
        <Text style={s.label}>{open ? 'Cancel entry' : 'Log a measured carry'}</Text>
      </Pressable>
      {open && (
        <>
          <Text style={s.text}>
            For a normal swing, enter yards to first landing. Leave out roll. One carry can start a tentative pick.
          </Text>
          {suggested && <Pressable accessibilityRole="button" onPress={() => setName(suggested)} style={s.button}>
            <Text style={s.label}>I used {suggested}</Text>
          </Pressable>}
          <TextInput
            accessibilityLabel="Club played"
            placeholder="Club, e.g. 7i"
            placeholderTextColor="#B6C1D0"
            maxLength={80}
            style={s.input}
            value={name}
            onChangeText={setName}
          />
          <TextInput
            accessibilityLabel="Actual carry in yards"
            keyboardType="decimal-pad"
            placeholder="Measured carry in yards"
            placeholderTextColor="#B6C1D0"
            maxLength={6}
            style={s.input}
            value={yards}
            onChangeText={(v) => setYards(v.replace(',', '.'))}
          />
          <Pressable accessibilityRole="button" disabled={!valid} style={s.button} onPress={save}>
            <Text style={[s.label, !valid && { color: '#C5D0DE' }]}>Save carry</Text>
          </Pressable>
        </>
      )}
      {!!note && (
        <Text accessibilityLiveRegion="polite" style={s.text}>
          {store.roundSaveFailed ? 'Save failed. Keep the round open.' : note}
        </Text>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  label: { fontSize: 17, fontWeight: '700', color: '#B7E871' },
  text: { fontSize: 17, lineHeight: 22, color: 'white' },
  input: {
    minHeight: 54,
    borderWidth: 1,
    borderColor: '#B6C1D0',
    borderRadius: 12,
    color: 'white',
    fontSize: 17,
    paddingHorizontal: 12,
  },
  button: {
    minHeight: 52,
    borderWidth: 1,
    borderRadius: 12,
    borderColor: '#688099',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
