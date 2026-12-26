import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';
import { colors } from '@coopr/tokens';
import { useLocalStore } from '../src/local-store';
import { Button, Card, Muted, Screen, Title } from '../src/ui';

export default function SetupScreen() {
  const { clubs, bagNote, bagStatus, bagMessage, moveClub, founderTools, addClub } = useLocalStore();
  const [clubName, setClubName] = useState('');
  const inPlay = clubs.filter((club) => club.slot === 'in_play');
  const testing = clubs.filter((club) => club.slot === 'testing');

  return (
    <Screen>
      <Title>Setup</Title>
      <Muted>Choose up to 14 clubs for play. Other clubs stay available for testing.</Muted>
      {inPlay.length === 0 ? <Muted>No clubs yet. Add a name below, or import a CSV. This build does not include a sample bag.</Muted> : null}
      {founderTools && bagNote ? (
        <Card>
          <Muted>{`In play is ${bagStatus ?? 'unspecified'}. ${bagNote}`}</Muted>
        </Card>
      ) : null}
          {process.env.EXPO_PUBLIC_FOUNDER_TOOLS === '1' ? <Button label="TrackMan & distances" onPress={() => router.push('/bag/distances')} /> : null}
      <Card>
        <Text style={styles.label}>Add a club</Text>
        <TextInput value={clubName} onChangeText={setClubName} placeholder="Club name" placeholderTextColor={colors.muted} style={styles.input} />
        <Button
          label="Add to the bag"
          tone="ghost"
          onPress={() => {
            addClub(clubName);
            setClubName('');
          }}
        />
      </Card>
      {inPlay.map((club) => (
        <Card key={club.id}>
          <Text style={styles.label}>{club.label}</Text>
          <Text style={styles.move} onPress={() => moveClub(club.id, 'testing')}>
            Move to testing
          </Text>
        </Card>
      ))}
      {testing.map((club) => (
        <Card key={club.id}>
          <Text style={styles.label}>{club.label}</Text>
          <Text style={styles.move} onPress={() => moveClub(club.id, 'in_play')}>
            Move into the 14
          </Text>
        </Card>
      ))}
      {bagMessage ? <Muted>{bagMessage}</Muted> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.navy, fontSize: 22, fontWeight: '800' },
  move: { color: colors.navy, fontSize: 18, fontWeight: '800', paddingVertical: 8 },
  input: {
    color: colors.navy,
    backgroundColor: colors.white,
    borderColor: colors.navy,
    borderWidth: 2,
    borderRadius: 14,
    minHeight: 56,
    paddingHorizontal: 14,
    fontSize: 18,
  },
  csv: {
    color: colors.navy,
    backgroundColor: colors.white,
    borderColor: colors.navy,
    borderWidth: 2,
    borderRadius: 14,
    minHeight: 140,
    padding: 14,
    fontSize: 16,
  },
});
