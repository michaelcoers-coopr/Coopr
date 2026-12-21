import { useEffect, useMemo, useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { TextInput, View } from 'react-native';
import { courseKeyForName } from '../../src/courses/pick';
import { rememberEventCard } from '../../src/events/card';
import { canSaveEvent, eventRequest, loadPublicEvent, loadSession, outboxNote, saveSession, sessionFromJoin } from '../../src/events/client';
import type { PublicEvent } from '../../src/events/types';
import { BigButton, EventFrame, EventTitle, FieldLabel, inputStyle, Note } from '../../src/events/ui';
import { useLocalStore } from '../../src/local-store';

export default function JoinEvent() {
  const params = useLocalSearchParams<{ code?: string }>();
  const initial = typeof params.code === 'string' ? params.code.toUpperCase() : '';
  const { displayName } = useLocalStore();
  const [code, setCode] = useState(initial);
  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [name, setName] = useState(displayName.trim());
  const [teamQuery, setTeamQuery] = useState('');
  const [groupId, setGroupId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const linked = initial.length > 0;

  useEffect(() => {
    if (displayName.trim()) setName((current) => current || displayName.trim());
  }, [displayName]);

  useEffect(() => {
    if (!initial) return;
    let stop = false;
    void loadPublicEvent(initial).then((next) => {
      if (!stop) setEvent(next);
    });
    return () => {
      stop = true;
    };
  }, [initial]);

  const matches = useMemo(() => {
    const groups = event?.groups ?? [];
    const needle = teamQuery.trim().toLowerCase();
    const filtered = needle ? groups.filter((group) => group.name.toLowerCase().includes(needle)) : groups;
    return filtered.slice(0, 6);
  }, [event, teamQuery]);
  const selected = event?.groups.find((group) => group.id === groupId) ?? (matches.length === 1 ? matches[0] : null);

  const lookup = async () => {
    setError(null);
    const next = await loadPublicEvent(code);
    if (!next) {
      setError('No event with that code.');
      setEvent(null);
      return;
    }
    setEvent(next);
  };

  const enter = async (body: { groupId: string; playerId?: string; name?: string; playerName?: string; teamName?: string }) => {
    if (!canSaveEvent()) return setError('Enable storage before joining.');
    const current = loadSession();
    if (current?.code === event?.code && current?.groupId === body.groupId && current?.role === 'scorer') {
      router.replace('/event/round');
      return;
    }
    if (outboxNote()) return setError('Resolve pending scores before switching events.');
    const result = await eventRequest(`/v1/events/${encodeURIComponent(event?.code ?? code)}/join`, { method: 'POST', body });
    const session = sessionFromJoin(event?.code ?? code, result.body);
    if (!session) {
      setError(typeof result.body.error === 'string' ? result.body.error : 'Join did not go through.');
      return;
    }
    if (event?.pars.length === 18) {
      rememberEventCard({
        code: session.code,
        courseName: event.courseName,
        courseKey: courseKeyForName(event.courseName) ?? undefined,
        pars: [...event.pars],
      });
    }
    saveSession({ ...session, pars: event?.pars ? [...event.pars] : undefined, courseName: event?.courseName });
    router.replace('/event/round');
  };

  return (
    <EventFrame>
      <Stack.Screen options={{ title: 'Join', headerShown: false }} />
      <BigButton label="Back" tone="navy" onPress={() => router.back()} />
      <EventTitle>Join</EventTitle>
      <Note>{linked ? 'Pick your team, then score or watch.' : 'Your name is enough. No account.'}</Note>
      {linked ? null : (
        <>
          <FieldLabel>Code</FieldLabel>
          <TextInput accessibilityLabel="Join code" value={code} onChangeText={(value) => setCode(value.toUpperCase())} autoCapitalize="characters" style={inputStyle} />
          <BigButton label="Find the event" tone="navy" onPress={() => void lookup()} />
        </>
      )}
      {event ? <Note>{`${event.name} · ${event.charityName}`}</Note> : null}
      {event ? (
        <>
          <FieldLabel>Team</FieldLabel>
          <TextInput
            accessibilityLabel="Find your team"
            value={teamQuery}
            onChangeText={setTeamQuery}
            placeholder="Type a team"
            placeholderTextColor="#3D4C60"
            style={inputStyle}
          />
          {matches.map((group) => (
            <BigButton
              key={group.id}
              label={group.name}
              tone={selected?.id === group.id ? 'lime' : 'navy'}
              onPress={() => setGroupId(group.id)}
            />
          ))}
          {selected ? (
            <View style={{ gap: 8 }}>
              <Note>{name ? `Playing as ${name}` : 'Add your name'}</Note>
              {name ? null : (
                <TextInput accessibilityLabel="Your name" value={name} onChangeText={setName} placeholder="Your name" placeholderTextColor="#3D4C60" style={inputStyle} />
              )}
              {selected.players.filter((player) => player.role === 'scorer').map((player) => (
                <BigButton
                  key={player.id}
                  label={player.claimed ? `Watch as ${player.name}` : 'Be the scorer'}
                  tone="red"
                  onPress={() => void enter({
                    groupId: selected.id,
                    playerId: player.id,
                    playerName: name || undefined,
                  })}
                />
              ))}
              <BigButton
                label="Watch this team"
                tone="navy"
                onPress={() => void enter({ groupId: selected.id, name: name || 'Guest' })}
              />
            </View>
          ) : null}
        </>
      ) : null}
      {error ? <Note>{error}</Note> : null}
    </EventFrame>
  );
}
