import { useState } from 'react';
import { Text, TextInput, ScrollView, View, Pressable, KeyboardAvoidingView, Platform } from 'react-native';
import { Stack, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import type { BagNumber } from '@coopr/engine';
import { useNumbers } from '../../src/golf';
import { type PlayingClub, useLocalStore } from '../../src/local-store';
import { tryUpdateDevice } from '../../src/device-store';
import { AppTabs } from '../../src/home/tabs';
import { useBagScan } from '../../src/bag-scan/session';
import { s, Action, lime } from '../../src/clubhouse';

function ClubRow({ club, n }: { club: PlayingClub; n?: BagNumber }) {
  const store = useLocalStore(),
    playing = club.slot === 'in_play';
  const [yards, set] = useState(n ? String(n.yards) : '');
  const [metric, choose] = useState(n?.metric ?? 'carry');
  const [dirty, edit] = useState(false),
    [error, show] = useState('');
  const label = club.label.split(' · ')[0]!;
  function save() {
    if (!/^[0-9]{1,3}$/.test(yards) || Number(yards) < 1 || Number(yards) > 500) {
      show('Enter 1 to 500 yards.');
      return;
    }
    const ok = tryUpdateDevice((x) => ({
      ...x,
      settings: {
        ...x.settings,
        numbers: { ...x.settings.numbers, [club.id]: { metric, yards: Number(yards), source: 'entered' } },
      },
    }));
    if (ok) {
      edit(false);
      show('');
    } else show('Couldn’t save. Try again.');
  }
  return (
    <View style={{ paddingVertical: 14, gap: 9, borderTopWidth: 1, borderColor: '#436580' }}>
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Text style={[s.body, { fontWeight: '800', fontSize: 21 }]}>{label}</Text>
          <Text style={s.body}>{n ? n.source + ' ' + n.metric : 'No data'}</Text>
        </View>
        <TextInput
          accessibilityLabel={label + ' yards'}
          style={[s.input, { fontSize: 34, fontWeight: '800', width: 108, textAlign: 'center', padding: 6 }]}
          value={yards}
          selectTextOnFocus
          keyboardType="number-pad"
          placeholder="—"
          placeholderTextColor="#DAE5F4"
          maxLength={3}
          onChangeText={(v) => {
            set(v);
            edit(true);
          }}
          onSubmitEditing={save}
        />
      </View>
      {n?.reviewConfidence && (
        <Text style={[s.body, { color: '#FFDA83' }]}>
          {n.reviewNote}{'\n'}{n.label} · {n.reviewConfidence} confidence
        </Text>
      )}
      <View style={s.row}>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: playing }}
          accessibilityLabel={label + ' in play'}
          style={[s.button, { flex: 1 }]}
          onPress={() => store.moveClub(club.id, playing ? 'testing' : 'in_play')}
        >
          <Text style={[s.body, { color: playing ? lime : 'white' }]}>{playing ? '✓ In play' : 'Out'}</Text>
        </Pressable>
        {(['carry', 'total'] as const).map((k) => (
          <Pressable
            key={k}
            accessibilityRole="radio"
            accessibilityLabel={label + ' ' + k}
            accessibilityState={{ checked: k === metric }}
            style={[s.button, { paddingHorizontal: 10 }, metric === k && { borderColor: lime, borderWidth: 1 }]}
            onPress={() => {
              choose(k);
              edit(true);
            }}
          >
            <Text style={s.body}>{k === 'carry' ? 'Carry' : 'Total'}</Text>
          </Pressable>
        ))}
      </View>
      {dirty && <Action title="Save yards" bright onPress={save} />}
      {!!error && <Text style={s.body}>{error}</Text>}
    </View>
  );
}
export default function Bag() {
  const { clubs, bagMessage, addClub } = useLocalStore(),
    { numbers } = useNumbers();
  const [name, set] = useState('');
  const scan = useBagScan();
  return (
    <SafeAreaView edges={['top']} style={s.page}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
          <Text style={s.title}>My bag</Text>
          <Text style={s.label}>{clubs.filter((c) => c.slot === 'in_play').length} / 14 in play</Text>
          <Text style={s.body}>How far it flies (carry){'\n'}How far it ends up (total)</Text>
          {clubs.map((c) => {
            const n = numbers.find((v) => v.clubId === c.id);
            return <ClubRow key={c.id + JSON.stringify(n)} club={c} n={n} />;
          })}
          <TextInput
            style={s.input}
            placeholder="Add a club by name"
            placeholderTextColor="#C6DAEE"
            accessibilityLabel="Club name"
            value={name}
            onChangeText={set}
            maxLength={50}
          />
          <Action
            title="Add club"
            onPress={() => {
              if (name.trim()) {
                addClub(name);
                set('');
              }
            }}
          />
          <Action
            title="Scan a club"
            onPress={() => {
              scan.startNew();
              router.push('/bag/add');
            }}
          />
          {process.env.EXPO_PUBLIC_FOUNDER_TOOLS === '1' && (
            <Action title="Import TrackMan" onPress={() => router.push('/bag/distances')} />
          )}
        </ScrollView>
        {!!bagMessage && <Text style={s.body}>{bagMessage}</Text>}
      </KeyboardAvoidingView>
      <AppTabs current="bag" />
    </SafeAreaView>
  );
}
