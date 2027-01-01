import { useState } from 'react';
import { router, Stack } from 'expo-router';
import { Pressable, Text, TextInput, View } from 'react-native';
import { font, touch } from '@coopr/tokens';
import { searchCourses } from '../../src/events/courses';
import { canSaveEvent, eventRequest, saveOrganizerToken } from '../../src/events/client';
import { mulliganLine } from '../../src/events/mulligans';
import { AUBURN_KEY, PANTHERS_ACCENT, type EventFormat, type GuestRole, type MulliganScope, type StartStyle } from '../../src/events/types';
import { BigButton, Choice, EventFrame, EventTitle, FieldLabel, ink, inputStyle, Note } from '../../src/events/ui';

interface DraftPlayer {
  name: string;
  role: GuestRole;
}

interface DraftGroup {
  name: string;
  players: DraftPlayer[];
}

const today = () => new Date().toISOString().slice(0, 10);

function parseMulliganLimit(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const max = Number(trimmed);
  return max <= 20 ? max : null;
}

export default function NewEvent() {
  const [name, setName] = useState('');
  const [charityName, setCharityName] = useState('');
  const [charityUrl, setCharityUrl] = useState('');
  const [date, setDate] = useState(today());
  const [startTime, setStartTime] = useState('07:30');
  const [format, setFormat] = useState<EventFormat>('scramble');
  const [startStyle, setStartStyle] = useState<StartStyle>('modified-shotgun');
  const [courseQuery, setCourseQuery] = useState('');
  const [courseKey, setCourseKey] = useState(AUBURN_KEY);
  const [accent, setAccent] = useState(PANTHERS_ACCENT);
  const [mulliganScope, setMulliganScope] = useState<MulliganScope>('team');
  const [mulliganMax, setMulliganMax] = useState('4');
  const [groups, setGroups] = useState<DraftGroup[]>([{ name: 'Group 1', players: [{ name: '', role: 'scorer' }] }]);
  const [createToken, setCreateToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!/^\d{1,2}:\d{2}$/.test(startTime.trim())) {
      setError('Use a start time like 07:30.');
      return;
    }
    const max = parseMulliganLimit(mulliganMax);
    if (max == null) {
      setError('Enter a whole mulligan limit from 0 to 20.');
      return;
    }
    if (busy) return;
    if (!canSaveEvent()) return setError('Enable storage before creating an event.');
    setBusy(true);
    setError(null);
    const result = await eventRequest('/v1/events', {
      method: 'POST',
      createToken,
      body: {
        name,
        charityName,
        charityUrl: charityUrl.trim() || null,
        date,
        startTime,
        format,
        startStyle,
        groups,
        courseKey,
        accent,
        mulliganScope,
        mulliganMax: max,
      },
    });
    setBusy(false);
    const event = result.body.event as { code?: string } | undefined;
    const token = result.body.organizerToken;
    if (result.status !== 201 || !event?.code || typeof token !== 'string') {
      setError(typeof result.body.error === 'string' ? result.body.error : 'The event did not save.');
      return;
    }
    saveOrganizerToken(event.code, token);
    router.replace(`/event/manage?code=${event.code}`);
  };

  return (
    <EventFrame>
      <Stack.Screen options={{ title: 'New event' }} />
      <EventTitle>New event</EventTitle>
      <Note>One scorer posts for each group.</Note>
      <FieldLabel>Organizer create token</FieldLabel>
      <TextInput accessibilityLabel="Organizer create token" value={createToken} onChangeText={setCreateToken} autoCapitalize="none" autoCorrect={false} secureTextEntry style={inputStyle} />
      <Note>Only an organizer with the create token can open a new event. The token is not stored in the app.</Note>
      <FieldLabel>Course</FieldLabel>
      <TextInput accessibilityLabel="Search courses" value={courseQuery} onChangeText={setCourseQuery} placeholder="Search courses" placeholderTextColor={ink.muted} style={inputStyle} />
      {searchCourses(courseQuery).map((course) => (
        <Choice key={course.key} label={course.name} on={courseKey === course.key} onPress={() => setCourseKey(course.key)} />
      ))}
      {searchCourses(courseQuery).length === 0 ? <Note>No card for that course yet. Auburn and High Cedars are ready.</Note> : null}
      <FieldLabel>Board color</FieldLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[['Teal', PANTHERS_ACCENT], ['Navy', '#0B1F3A'], ['Lime', '#8AC926'], ['Red', '#C8102E']].map(([label, color]) => (
          <Choice key={color} label={label ?? ''} on={accent === color} onPress={() => setAccent(color ?? PANTHERS_ACCENT)} />
        ))}
      </View>
      <FieldLabel>Mulligans</FieldLabel>
      <Note>{mulliganLine({ name: name.trim() || 'This event', mulliganMax: parseMulliganLimit(mulliganMax) ?? 0, mulliganScope })}</Note>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Choice label="Per team" on={mulliganScope === 'team'} onPress={() => setMulliganScope('team')} />
        <Choice label="Per player" on={mulliganScope === 'player'} onPress={() => setMulliganScope('player')} />
      </View>
      <TextInput accessibilityLabel="Mulligan limit" value={mulliganMax} onChangeText={setMulliganMax} keyboardType="number-pad" style={inputStyle} />
      <FieldLabel>Event name</FieldLabel>
      <TextInput accessibilityLabel="Event name" value={name} onChangeText={setName} style={inputStyle} />
      <FieldLabel>Charity</FieldLabel>
      <TextInput accessibilityLabel="Charity name" value={charityName} onChangeText={setCharityName} style={inputStyle} />
      <FieldLabel>Date</FieldLabel>
      <TextInput accessibilityLabel="Event date" value={date} onChangeText={setDate} autoCapitalize="none" style={inputStyle} />
      <FieldLabel>Start time</FieldLabel>
      <TextInput accessibilityLabel="Start time" value={startTime} onChangeText={setStartTime} autoCapitalize="none" placeholder="07:30" placeholderTextColor={ink.muted} style={inputStyle} />
      <FieldLabel>Format</FieldLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Choice label="Scramble" on={format === 'scramble'} onPress={() => setFormat('scramble')} />
        <Choice label="Stroke play" on={format === 'stroke'} onPress={() => setFormat('stroke')} />
      </View>
      <FieldLabel>Start</FieldLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Choice label="Modified shotgun" on={startStyle === 'modified-shotgun'} onPress={() => setStartStyle('modified-shotgun')} />
        <Choice label="Shotgun" on={startStyle === 'shotgun'} onPress={() => setStartStyle('shotgun')} />
        <Choice label="Tee times" on={startStyle === 'tee-times'} onPress={() => setStartStyle('tee-times')} />
      </View>
      <FieldLabel>Charity link</FieldLabel>
      {/* LEGAL REVIEW: outbound link only. COOPR does not collect donations. */}
      <TextInput accessibilityLabel="Charity link" value={charityUrl} onChangeText={setCharityUrl} autoCapitalize="none" autoCorrect={false} placeholder="https://" placeholderTextColor={ink.muted} style={inputStyle} />
      <Note>LEGAL REVIEW: this link leaves COOPR. We do not take donations here.</Note>
      {groups.map((group, groupIndex) => (
        <View key={groupIndex} style={{ gap: 8 }}>
          <FieldLabel>{`Group ${groupIndex + 1}`}</FieldLabel>
          <TextInput
            accessibilityLabel={`Group ${groupIndex + 1} name`}
            value={group.name}
            onChangeText={(value) => setGroups((current) => current.map((item, index) => index === groupIndex ? { ...item, name: value } : item))}
            style={inputStyle}
          />
          {group.players.map((player, playerIndex) => (
            <TextInput
              key={playerIndex}
              accessibilityLabel={player.role === 'scorer' ? `Scorer in group ${groupIndex + 1}` : `Player in group ${groupIndex + 1}`}
              value={player.name}
              placeholder={player.role === 'scorer' ? 'Scorer' : 'Watching'}
              placeholderTextColor={ink.muted}
              onChangeText={(value) => setGroups((current) => current.map((item, index) => {
                if (index !== groupIndex) return item;
                return { ...item, players: item.players.map((entry, entryIndex) => entryIndex === playerIndex ? { ...entry, name: value } : entry) };
              }))}
              style={inputStyle}
            />
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Add a player to group ${groupIndex + 1}`}
            onPress={() => setGroups((current) => current.map((item, index) => index === groupIndex ? { ...item, players: [...item.players, { name: '', role: 'viewer' }] } : item))}
            style={{ minHeight: touch, justifyContent: 'center' }}
          >
            <Text style={{ color: ink.navy, fontFamily: font.family, fontWeight: '700' }}>Add a player</Text>
          </Pressable>
        </View>
      ))}
      <BigButton
        label="Add a group"
        tone="navy"
        onPress={() => setGroups((current) => [...current, { name: `Group ${current.length + 1}`, players: [{ name: '', role: 'scorer' }] }])}
      />
      {error ? <Note>{error}</Note> : null}
      <BigButton label={busy ? 'Saving' : 'Create event'} onPress={() => void create()} />
    </EventFrame>
  );
}
