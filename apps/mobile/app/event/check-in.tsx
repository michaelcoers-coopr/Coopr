import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { eventRequest, joinLink, loadOrganizerToken, loadPublicEvent } from '../../src/events/client';
import { JoinQr } from '../../src/events/qr';
import type { PublicEvent } from '../../src/events/types';
import { BigButton, EventFrame, EventTitle, Note } from '../../src/events/ui';

/** Organizer desk. Who is here, and which scorer claimed the team. */
export default function CheckInDesk() {
  const params = useLocalSearchParams<{ code?: string }>();
  const code = typeof params.code === 'string' ? params.code.toUpperCase() : '';
  const token = code ? loadOrganizerToken(code) : null;
  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    if (!code) return;
    setEvent(await loadPublicEvent(code));
  }, [code]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const mark = async (groupId: string, inn: boolean) => {
    const result = await eventRequest(`/v1/events/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      token,
      body: { checkIn: { groupId, in: inn } },
    });
    if (result.status !== 200) setError(typeof result.body.error === 'string' ? result.body.error : 'Check-in did not save.');
    else setError(null);
    await refresh();
  };
  return (
    <EventFrame>
      <Stack.Screen options={{ title: 'Check-in' }} />
      <EventTitle>Check-in</EventTitle>
      {code ? <JoinQr value={joinLink(code)} size={168} /> : null}
      {(event?.groups ?? []).map((group) => {
        const scorer = group.players.find((player) => player.role === 'scorer' && player.claimed);
        return (
          <View key={group.id} style={{ minHeight: 56, gap: 4 }}>
            <Text style={{ color: '#0B1F3A', fontSize: 18, fontWeight: '800' }}>{group.name}</Text>
            <Text style={{ color: '#0B1F3A', fontSize: 16 }}>{group.checkedIn ? 'Checked in' : 'Not checked in'}</Text>
            <Text style={{ color: '#0B1F3A', fontSize: 16 }}>{scorer ? `Scorer ${scorer.name}` : 'No scorer yet'}</Text>
            <BigButton label={group.checkedIn ? 'Undo check-in' : 'Check in'} tone={group.checkedIn ? 'navy' : 'lime'} onPress={() => void mark(group.id, !group.checkedIn)} />
          </View>
        );
      })}
      {error ? <Note>{error}</Note> : null}
    </EventFrame>
  );
}
