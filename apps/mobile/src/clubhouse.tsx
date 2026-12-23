import { Pressable, Text, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { writePlayerSettings } from './device-store';
import { useSnapshot } from './golf';
export const navy = '#071B30',
  lime = '#C5F45D',
  paper = '#F5FAFB';
export const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: navy },
  pad: { paddingHorizontal: 20, paddingVertical: 16, gap: 14, flexGrow: 1 },
  title: { fontWeight: '900', fontSize: 34, lineHeight: 38, color: paper, letterSpacing: -1.2 },
  label: { fontSize: 17, fontWeight: '800', color: lime },
  body: { fontSize: 17, lineHeight: 23, color: '#D6E7F7' },
  button: {
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 10,
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: '#183955',
  },
  input: {
    borderColor: '#80ABCA',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 20,
    color: paper,
    minHeight: 52,
  },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
});
export function Action({
  title,
  onPress,
  bright = false,
  label = title,
}: {
  title: string;
  label?: string;
  onPress: () => void;
  bright?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [s.button, bright && { backgroundColor: lime }, pressed && { opacity: 0.78 }]}
    >
      <Text style={{ fontSize: 18, fontWeight: '800', color: bright ? navy : paper, textAlign: 'center' }}>
        {title}
      </Text>
    </Pressable>
  );
}
export function Courses() {
  const snap = useSnapshot();
  return (
    <View style={{ gap: 10 }}>
      {!snap.settings.lastCourse && <TonePicker />}
      {(['High Cedars', 'Auburn'] as const).map((name, i) => {
        const round = i ? snap.auburnOpen : snap.highCedarsOpen;
        return (
          <Action
            key={name}
            bright={!i}
            title={name + (round ? ' · Resume ' + round.hole : '')}
            label={'Play ' + name}
            onPress={() => router.replace(i ? '/auburn/play' : '/cedars/play')}
          />
        );
      })}
    </View>
  );
}
export function TonePicker() {
  const {
    settings: { tone = 'Needle' },
  } = useSnapshot();
  return (
    <View style={{ backgroundColor: navy, gap: 6, borderRadius: 18, padding: 2 }}>
      <Text style={s.label}>Your caddie</Text>
      {(['Straight', 'Needle', 'Roast'] as const).map((t, i) => (
        <Pressable
          key={t}
          accessibilityRole="radio"
          accessibilityState={{ checked: t === tone }}
          accessibilityLabel={t}
          onPress={() => writePlayerSettings({ tone: t })}
          style={[
            s.button,
            { paddingHorizontal: 10, paddingVertical: 4 },
            t === tone && { backgroundColor: lime },
          ]}
        >
          <Text style={[s.body, { color: t === tone ? navy : paper, fontWeight: '800' }]}>
            {t}
            {t === tone ? '  ✓' : ''}
          </Text>
          <Text style={[s.body, t === tone && { color: navy }]}>
            {['Center of the green.', 'Nice. Stay humble.', 'The trees filed a claim.'][i]}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
