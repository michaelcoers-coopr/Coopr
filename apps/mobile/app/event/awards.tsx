import { useCallback, useEffect, useState } from 'react';
import { Text, TextInput } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { eventRequest, loadOrganizerToken, loadPublicEvent } from '../../src/events/client';
import type { PublicEvent } from '../../src/events/types';
import { BigButton, EventFrame, EventTitle, Note, inputStyle } from '../../src/events/ui';

/** Contest results. Holes stay empty until the organizer sets them. Locked results stay. */
export default function AwardsScreen() {
  const params = useLocalSearchParams<{ code?: string }>();
  const code = typeof params.code === 'string' ? params.code.toUpperCase() : '';
  const token = code ? loadOrganizerToken(code) : null;
  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [winner, setWinner] = useState('');
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    if (!code) return;
    setEvent(await loadPublicEvent(code));
  }, [code]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const holes = [
    ...(event?.contests.closestToPin ?? []).map((hole) => ({ kind: 'closest' as const, hole })),
    ...(event?.contests.longestDrive ?? []).map((hole) => ({ kind: 'drive' as const, hole })),
  ];
  const save = async (kind: 'closest' | 'drive', hole: number) => {
    const result = await eventRequest(`/v1/events/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      token,
      body: { contestAward: { kind, hole, winner } },
    });
    if (result.status !== 200) setError(typeof result.body.error === 'string' ? result.body.error : 'That winner did not save.');
    else setError(null);
    await refresh();
  };
  const lock = async (locked: boolean) => {
    if (locked && holes.some((item) => !winner.trim() && !event?.contestAwards.some((award) => award.kind === item.kind && award.hole === item.hole && award.winner.trim()))) {
      setError('Enter a winner on every contest hole before locking.');
      return;
    }
    const result = await eventRequest(`/v1/events/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      token,
      body: { lockContests: locked },
    });
    if (result.status !== 200) setError(typeof result.body.error === 'string' ? result.body.error : 'Results did not lock.');
    else setError(null);
    await refresh();
  };
  return (
    <EventFrame>
      <Stack.Screen options={{ title: 'Awards' }} />
      <EventTitle>Awards</EventTitle>
      {error ? <Note>{error}</Note> : null}
      {event?.contestsLocked ? <Note>Results are locked.</Note> : <Note>Contest holes stay blank until you set them. Nothing here is guessed.</Note>}
      {holes.length === 0 ? <Note>No contest holes yet.</Note> : null}
      {holes.map((item) => {
        const award = event?.contestAwards.find((row) => row.kind === item.kind && row.hole === item.hole);
        return (
          <Text key={`${item.kind}-${item.hole}`} style={{ color: '#0B1F3A', fontSize: 18, fontWeight: '800' }}>
            {`${item.kind === 'closest' ? 'Closest to the pin' : 'Longest drive'} · hole ${item.hole} · ${award?.winner ?? 'No winner yet'}`}
          </Text>
        );
      })}
      {token && !event?.contestsLocked ? (
        <>
          <TextInput accessibilityLabel="Contest winner" value={winner} onChangeText={setWinner} placeholder="Winner name" placeholderTextColor="#3D4C60" style={inputStyle} />
          {holes.map((item) => (
            <BigButton key={`save-${item.kind}-${item.hole}`} label={item.kind === 'drive' ? `Save longest drive ${item.hole}` : `Save closest to the pin ${item.hole}`} tone="navy" onPress={() => void save(item.kind, item.hole)} />
          ))}
          <BigButton label="Lock results" onPress={() => void lock(true)} />
        </>
      ) : null}
      {token && event?.contestsLocked ? <BigButton label="Unlock results" tone="navy" onPress={() => void lock(false)} /> : null}
    </EventFrame>
  );
}
