import { ConfirmAction } from '../../src/events/confirm-action';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Share, Text, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { postDeskScore, eventRequest, joinLink, loadOrganizerToken, loadPublicEvent } from '../../src/events/client';
import { pickLogoFile } from '../../src/events/pick-logo';
import { JoinQr } from '../../src/events/qr';
import { validResetVersion, type PublicEvent } from '../../src/events/types';
import { mulliganLine } from '../../src/events/mulligans';
import { teamNameProblem } from '../../src/events/teams-csv';
import { duplicateStartLabels, nextOpenStart } from '../../src/events/starts';
import { SPONSOR_MENU } from '../../src/events/sponsor-menu';
import { BigButton, Choice, EventFrame, EventTitle, FieldLabel, ink, inputStyle, LeaderboardTable, LogoFit, Note } from '../../src/events/ui';

export default function ManageEvent() {
  const params = useLocalSearchParams<{ code?: string }>();
  const code = typeof params.code === 'string' ? params.code.toUpperCase() : '';
  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [sponsor, setSponsor] = useState('Sample Sponsor');
  const [groupId, setGroupId] = useState<string | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [hole, setHole] = useState('1');
  const [logoHole, setLogoHole] = useState<Record<string, number>>({});
  const [strokes, setStrokes] = useState('');
  useEffect(() => { setStrokes(''); }, [code, event?.resetVersion]);
  const [closest, setClosest] = useState('');
  const [drive, setDrive] = useState('');
  const [friends, setFriends] = useState('');
  const [csv, setCsv] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [starts, setStarts] = useState('');
  const [startError, setStartError] = useState<string | null>(null);
  const [startTime, setStartTime] = useState('07:30');
  const [teamName, setTeamName] = useState('');
  const [mulliganScope, setMulliganScope] = useState<'team' | 'player'>('team');
  const [mulliganMax, setMulliganMax] = useState('4');
  const [tiebreak, setTiebreak] = useState<'back-nine' | 'share'>('back-nine');
  const [error, setError] = useState<string | null>(null);
  const token = code ? loadOrganizerToken(code) : null;
  const link = code ? joinLink(code) : '';
  const refreshSeq = useRef(0);
  const rulesDirty = useRef(false);

  const refresh = useCallback(async () => {
    if (!code) return;
    const seq = ++refreshSeq.current;
    const next = await loadPublicEvent(code);
    if (seq !== refreshSeq.current) return;
    setEvent(next);
    if (next && !rulesDirty.current) {
      setMulliganScope(next.mulliganScope);
      setMulliganMax(String(next.mulliganMax));
      setTiebreak(next.tiebreak);
    }
    if (next?.startTime) setStartTime(next.startTime);
    const first = next?.groups[0];
    if (first && !groupId) {
      setGroupId(first.id);
      setPlayerId(first.players[0]?.id ?? null);
    }
  }, [code, groupId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const assign = async (id: string, slot: string, holeNumber: number | null) => {
    const result = await eventRequest(`/v1/events/${encodeURIComponent(code)}/logos`, {
      method: 'PATCH',
      token,
      body: { id, slot, hole: holeNumber },
    });
    if (result.status !== 200) setError(typeof result.body.error === 'string' ? result.body.error : 'The logo did not move.');
    await refresh();
  };

  const upload = async () => {
    const file = await pickLogoFile();
    if (!file) return;
    const result = await eventRequest(`/v1/events/${encodeURIComponent(code)}/logos`, {
      method: 'POST',
      token,
      body: { name: sponsor.trim() || file.name, dataUrl: file.dataUrl },
    });
    if (result.status !== 201) setError(typeof result.body.error === 'string' ? result.body.error : 'The logo did not save.');
    await refresh();
  };

  const importRoster = async () => {
    setImportError(null);
    const result = await eventRequest(`/v1/events/${encodeURIComponent(code)}/roster`, { method: 'POST', token, body: { csv } });
    if (result.status !== 200) {
      setImportError(typeof result.body.error === 'string' ? result.body.error : 'The teams did not import.');
      return;
    }
    await refresh();
  };
  const clearScores = async () => {
    setImportError(null);
    if (!event || event.code !== code || !validResetVersion(event.resetVersion)) return setImportError('Refresh the event before resetting.');
    const result = await eventRequest(`/v1/events/${encodeURIComponent(code)}/reset`, {
      method: 'POST', token, body: { resetVersion: event.resetVersion },
    });
    const cleared = result.body?.event as PublicEvent | undefined;
    if (result.status === 200 && cleared?.code === code && cleared.resetVersion === event.resetVersion + 1) {
      setEvent(cleared);
      setImportError('Scores, mulligans and hole locks cleared. Refresh all scorer cards.');
    } else {
      setImportError(result.status === 200 || !result.status || result.status >= 500
        ? 'Reset unconfirmed. Check the board before retrying.'
        : String(result.body?.error ?? 'Reset refused. Refresh the event.'));
    }
    await refresh();
  };
  const saveRules = async () => {
    if (!event || event.code !== code) return setError('Refresh the event before saving rules.');
    const max = Number(mulliganMax);
    if (!/^\d+$/.test(mulliganMax.trim()) || max > 20) return setError('Enter a whole mulligan limit from 0 to 20.');
    setError(null);
    const result = await eventRequest(`/v1/events/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      token,
      body: { mulliganScope, mulliganMax: max, tiebreak },
    });
    if (result.status !== 200) setError(typeof result.body.error === 'string' ? result.body.error : 'The rules did not save.');
    else rulesDirty.current = false;
    await refresh();
  };

  const saveStartTime = async () => {
    const result = await eventRequest(`/v1/events/${encodeURIComponent(code)}`, { method: 'PATCH', token, body: { startTime } });
    if (result.status !== 200) setError(typeof result.body.error === 'string' ? result.body.error : 'The start time did not save.');
    else setError(null);
    await refresh();
  };

  const addTeam = async () => {
    const problem = teamNameProblem(teamName.trim());
    if (problem) {
      setError(problem);
      return;
    }
    const result = await eventRequest(`/v1/events/${encodeURIComponent(code)}`, { method: 'PATCH', token, body: { addTeam: { name: teamName } } });
    if (result.status !== 200) setError(typeof result.body.error === 'string' ? result.body.error : 'The team did not save.');
    else {
      setError(null);
      setTeamName('');
    }
    await refresh();
  };

  const saveStarts = async () => {
    const lines = starts.split(/\n/).map((line) => line.trim()).filter(Boolean);
    const pairs = lines.map((line) => {
      const [name, holeText] = line.split(',').map((part) => part.trim());
      const group = event?.groups.find((item) => item.name.toLowerCase() === (name ?? '').toLowerCase());
      if (!group) return { error: `No team named ${name || 'that'}.` };
      const holeNumber = Number(holeText);
      if (!Number.isInteger(holeNumber) || holeNumber < 1 || holeNumber > 18) return { error: 'Starting holes are 1 to 18.' };
      return { groupId: group.id, hole: holeNumber };
    });
    const problem = pairs.find((pair): pair is { error: string } => 'error' in pair);
    if (problem) {
      setStartError(problem.error);
      setError(problem.error);
      return;
    }
    setStartError(null);
    const ready = pairs.flatMap((pair) => ('groupId' in pair ? [pair] : []));
    const result = await eventRequest(`/v1/events/${encodeURIComponent(code)}`, { method: 'PATCH', token, body: { starts: ready } });
    if (result.status !== 200) {
      const message = typeof result.body.error === 'string' ? result.body.error : 'The starting holes did not save.';
      setStartError(message);
      setError(message);
    } else setError(null);
    await refresh();
  };

  const saveCard = async () => {
    const holes = (value: string) => value.split(/[^0-9]+/).filter(Boolean).map(Number);
    const names = friends.split(',').map((item) => item.trim()).filter(Boolean);
    const body: Record<string, unknown> = {};
    if (closest.trim()) body.closestToPin = holes(closest);
    if (drive.trim()) body.longestDrive = holes(drive);
    if (names.length > 0) body.friends = names;
    const result = await eventRequest(`/v1/events/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      token,
      body,
    });
    if (result.status !== 200) setError(typeof result.body.error === 'string' ? result.body.error : 'The card did not save.');
    await refresh();
  };

  const postScore = async () => {
    const group = event?.groups.find((item) => item.id === groupId);
    const player = group?.players.find((item) => item.id === playerId) ?? group?.players[0];
    if (!group || !player || !event || event.code !== code) return;
    if (!validResetVersion(event.resetVersion)) return setError('Refresh the event before scoring.');
    if (!/^\d+$/.test(strokes.trim()) || !/^\d+$/.test(hole.trim())) return setError('Enter whole numbers for hole and score.');
    const result = await postDeskScore(code, token, {
      resetVersion: event.resetVersion, groupId: group.id, playerId: player.id,
      hole: Number(hole), strokes: Number(strokes),
    });
    setError(result);
    await refresh();
  };

  return (
    <EventFrame>
      <Stack.Screen options={{ title: 'Your event' }} />
      <EventTitle>{event?.name ?? 'Your event'}</EventTitle>
      {error ? <Note>{error}</Note> : null}
      <FieldLabel>Start time</FieldLabel>
      <TextInput accessibilityLabel="Start time" value={startTime} onChangeText={setStartTime} autoCapitalize="none" placeholder="07:30" placeholderTextColor={ink.muted} style={inputStyle} />
      <BigButton label="Save start time" tone="navy" onPress={() => void saveStartTime()} />
      <FieldLabel>Add a team</FieldLabel>
      <Note>A late team keeps the scores already posted and takes the next open start.</Note>
      <TextInput accessibilityLabel="New team name" value={teamName} onChangeText={setTeamName} placeholder="Team name" placeholderTextColor={ink.muted} style={inputStyle} />
      <BigButton label="Add a team" tone="navy" onPress={() => void addTeam()} />
      {event && nextOpenStart(event.groups) == null ? <Note>1A through 18B are full. Set a start by hand.</Note> : null}
      <Text accessibilityLabel={`Join code ${code}`} style={{ color: ink.navy, fontSize: 44, lineHeight: 54, fontWeight: '800', letterSpacing: 2 }}>{code}</Text>
      {link ? <JoinQr value={link} size={180} /> : null}
      <Note>{link}</Note>
      <BigButton
        label="Share the join link"
        onPress={() => void Share.share({ message: `${event?.name ?? 'Live event'}\n${link}\nCode ${code}` })}
      />
      <BigButton label="Open the board" tone="navy" onPress={() => router.push(`/event/${code}`)} />
      <BigButton label="TV mode" tone="lime" onPress={() => router.push(`/event/${code}/tv`)} />
      {event ? <LeaderboardTable event={event} /> : null}
      <FieldLabel>Sponsor logos</FieldLabel>
      <Note>PNG, JPG, or SVG. 512 KB. The mark fits inside its frame. No full-screen ads.</Note>
      <TextInput accessibilityLabel="Sponsor name" value={sponsor} onChangeText={setSponsor} style={inputStyle} />
      <BigButton label="Upload a logo" tone="navy" onPress={() => void upload()} />
      {event?.logos.map((logo) => (
        <View key={logo.id} style={{ gap: 8 }}>
          <LogoFit logo={logo} />
          <Note>{`${logo.name} · ${logo.slot === 'hole' ? `Hole ${logo.hole}` : logo.slot}`}</Note>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <BigButton label="Presented by" tone="navy" onPress={() => void assign(logo.id, 'title', null)} />
            <BigButton label="Team + Hole" tone="navy" onPress={() => void assign(logo.id, 'team-hole', logoHole[logo.id] ?? logo.hole ?? 1)} />
            <BigButton label="Kid photo" tone="navy" onPress={() => void assign(logo.id, 'kid-photo', logoHole[logo.id] ?? logo.hole ?? 1)} />
            <BigButton label="Panther Cup" tone="navy" onPress={() => void assign(logo.id, 'winning-prize', null)} />
            <BigButton label="Mulligan" tone="navy" onPress={() => void assign(logo.id, 'mulligan', null)} />
            <BigButton label="Prize partner" tone="navy" onPress={() => void assign(logo.id, 'prize-partner', null)} />
            <BigButton label="Share card" tone="navy" onPress={() => void assign(logo.id, 'recap', null)} />
          </View>
          <Note>LEGAL REVIEW: a player's photo needs a parent or guardian's consent. Use a placeholder until that is signed.</Note>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Previous hole for ${logo.name}`} onPress={() => setLogoHole((current) => ({ ...current, [logo.id]: Math.max(1, (current[logo.id] ?? logo.hole ?? 1) - 1) }))} style={{ minWidth: 56, minHeight: 56, alignItems: 'center', justifyContent: 'center', backgroundColor: ink.navy, borderRadius: 14 }}>
              <Text style={{ color: '#FFFFFF', fontSize: 22, fontWeight: '800' }}>−</Text>
            </Pressable>
            <Text style={{ color: ink.navy, fontSize: 18, fontWeight: '800', minWidth: 72 }}>{`Hole ${logoHole[logo.id] ?? logo.hole ?? 1}`}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Next hole for ${logo.name}`} onPress={() => setLogoHole((current) => ({ ...current, [logo.id]: Math.min(18, (current[logo.id] ?? logo.hole ?? 1) + 1) }))} style={{ minWidth: 56, minHeight: 56, alignItems: 'center', justifyContent: 'center', backgroundColor: ink.navy, borderRadius: 14 }}>
              <Text style={{ color: '#FFFFFF', fontSize: 22, fontWeight: '800' }}>+</Text>
            </Pressable>
            <BigButton label="On this hole" tone="lime" onPress={() => void assign(logo.id, 'hole', logoHole[logo.id] ?? logo.hole ?? 1)} />
          </View>
        </View>
      ))}
      <FieldLabel>Teams from the registration file</FieldLabel>
      <Note>Paste a CSV from Jotform: team name, then up to four golfers. A team name alone is enough. Replacement requires no scores, mulligan activity or hole locks. Otherwise use Add a team.</Note>
      <TextInput accessibilityLabel="Team CSV" value={csv} onChangeText={setCsv} multiline placeholder="Team name, Golfer 1, Golfer 2, Golfer 3, Golfer 4" placeholderTextColor={ink.muted} style={[inputStyle, { minHeight: 112 }]} />
      <BigButton label="Import teams" tone="navy" onPress={() => void importRoster()} />
      {importError ? <Note>{importError}</Note> : null}
      <Note>Clears all teams’ scores, mulligans and hole locks. Rosters stay. Earlier offline entries cannot sync. Ask scorers to refresh.</Note>
      <ConfirmAction scope={JSON.stringify([code, event?.resetVersion])}
        label="Clear scores, mulligans and hole locks"
        warning={`Reset ${event?.name} (${code}) for every team? All scores, mulligans and locks will be lost. Earlier offline entries will be held. This cannot be undone.`}
        run={clearScores} />
      <BigButton label="Check-in desk" tone="navy" onPress={() => router.push(`/event/check-in?code=${code}`)} />
      <BigButton label="Awards" tone="navy" onPress={() => router.push(`/event/awards?code=${code}`)} />
      <FieldLabel>Mulligan cap</FieldLabel>
      <Note>{mulliganLine({ name: event?.name ?? 'This event', mulliganMax: Math.max(0, Number(mulliganMax) || 0), mulliganScope })}</Note>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Choice label="Per team" on={mulliganScope === 'team'} onPress={() => { rulesDirty.current = true; setMulliganScope('team'); }} />
        <Choice label="Per player" on={mulliganScope === 'player'} onPress={() => { rulesDirty.current = true; setMulliganScope('player'); }} />
      </View>
      <TextInput accessibilityLabel="Mulligan limit" value={mulliganMax} onChangeText={(value) => { rulesDirty.current = true; setMulliganMax(value); }} keyboardType="number-pad" style={inputStyle} />
      <FieldLabel>Tiebreak</FieldLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Choice label="Back nine" on={tiebreak === 'back-nine'} onPress={() => { rulesDirty.current = true; setTiebreak('back-nine'); }} />
        <Choice label="Share the rank" on={tiebreak === 'share'} onPress={() => { rulesDirty.current = true; setTiebreak('share'); }} />
      </View>
      <BigButton label="Save rules" tone="navy" onPress={() => void saveRules()} />
      <FieldLabel>Starting holes</FieldLabel>
      <Note>Modified shotgun. One line per team: name, hole. Two teams can share a hole.</Note>
      <TextInput accessibilityLabel="Starting holes" value={starts} onChangeText={setStarts} multiline placeholder="Sample Team A, 1" placeholderTextColor={ink.muted} style={[inputStyle, { minHeight: 88 }]} />
      {startError ? <Note>{startError}</Note> : null}
      {event && duplicateStartLabels(event.groups).length > 0 ? <Note>{`Two teams share ${duplicateStartLabels(event.groups).join(', ')}.`}</Note> : null}
      <BigButton label="Save starting holes" tone="navy" onPress={() => void saveStarts()} />
      <FieldLabel>Sponsor menu</FieldLabel>
      <Note>Prices are a reference. The app does not take payment.</Note>
      {SPONSOR_MENU.map((item) => <Note key={item.id}>{`${item.label} ${item.price}. ${item.detail}`}</Note>)}
      <FieldLabel>On-course contests</FieldLabel>
      <TextInput accessibilityLabel="Closest to the pin holes" value={closest} onChangeText={setClosest} placeholder="Closest to the pin holes" placeholderTextColor={ink.muted} style={inputStyle} />
      <TextInput accessibilityLabel="Longest drive holes" value={drive} onChangeText={setDrive} placeholder="Longest drive holes" placeholderTextColor={ink.muted} style={inputStyle} />
      <FieldLabel>Friend of the Panthers</FieldLabel>
      <TextInput accessibilityLabel="Friend names" value={friends} onChangeText={setFriends} placeholder="Names, separated by commas" placeholderTextColor={ink.muted} style={inputStyle} />
      <BigButton label="Save the card" tone="navy" onPress={() => void saveCard()} />
      <FieldLabel>Fix a score</FieldLabel>
      {event?.groups.map((group) => (
        <BigButton key={group.id} label={group.name} tone={groupId === group.id ? 'lime' : 'navy'} onPress={() => { setGroupId(group.id); setPlayerId(group.players[0]?.id ?? null); }} />
      ))}
      {event?.format === 'stroke' ? event.groups.find((group) => group.id === groupId)?.players.map((player) => (
        <BigButton key={player.id} label={player.name} tone={playerId === player.id ? 'lime' : 'navy'} onPress={() => setPlayerId(player.id)} />
      )) : null}
      <TextInput accessibilityLabel="Hole number" value={hole} onChangeText={setHole} keyboardType="number-pad" style={inputStyle} />
      <TextInput accessibilityLabel="Strokes" value={strokes} onChangeText={setStrokes} keyboardType="number-pad" style={inputStyle} />
      <BigButton label="Save score" onPress={() => void postScore()} />
    </EventFrame>
  );
}
