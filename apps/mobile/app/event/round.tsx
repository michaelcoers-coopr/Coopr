import { ConfirmAction } from '../../src/events/confirm-action';
import {EventPick} from '../../src/events/event-pick';
import { useCallback, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, Stack, useFocusEffect } from 'expo-router';
import { validResetVersion } from '../../src/events/types';
import { dismissHeldUses, pendingMulligans, dismissResetScores, resetScoresForReview, cachedPublicEvent, flushEventOutbox, loadPublicEvent, loadSession, localEventScores, outboxNote, POLL_MS, postMulligan, queueEventScore } from '../../src/events/client';
import { mergeHoleScores } from '../../src/events/glance';
import { currentPlayingHole, nextUnscoredHole, shotgunOrder, viewerScoreMessage } from '../../src/events/shotgun';
import { recapSummary, thruHud } from '../../src/events/summary';
import { startLabel } from '../../src/events/starts';
import { BigButton, EventFrame, ink, LogoMark, Note } from '../../src/events/ui';

// Keep the event card separate from the golfer's own scores and advice policy.
export default function EventRound() {
  const session = loadSession();
  const code = session?.code ?? '';
  const [event, setEvent] = useState(() => cachedPublicEvent(code));
  const version = useRef(event?.resetVersion);
  const [selected, select] = useState<number | null>(null);
  const [player, setPlayer] = useState<string | null>(null);
  const [usePlayer, setUsePlayer] = useState<{ scope: string; id: string } | null>(null);
  const [draft, setDraft] = useState<{ hole: number; playerId: string | null; resetVersion: number; strokes: number } | null>(null);
  const [message, report] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useRef<() => void>(() => {});
  useFocusEffect(useCallback(() => {
    let active = true;
    let running = false;
    let again = false;
    async function poll() {
      if (!active || !code) return;
      if (running) { again = true; return; }
      running = true;
      try {
        try { await flushEventOutbox(); }
        catch { if (active) report('Sync could not save. Check phone storage and review the board.'); }
        const latest = await loadPublicEvent(code);
        if (active && latest) {
          if (version.current !== latest.resetVersion) {
            if (version.current !== undefined) report('Event reset. Check the new card before scoring.');
            version.current = latest.resetVersion;
            setDraft(null);
            select(null);
          }
          setEvent(latest);
        }
      } catch {
        if (active) report('Check the saved card before leaving this screen.');
      } finally {
        running = false;
        if (again) { again = false; void poll(); }
      }
    }
    refresh.current = () => void poll();
    void poll();
    const timer = setInterval(() => void poll(), POLL_MS);
    return () => { active = false; clearInterval(timer); };
  }, [code]));
  const note = outboxNote();
  const team = event?.code === code && event.groups.find(g => g.id === session?.groupId);
  if (!session || !team || !event) return <EventFrame>
    {note && <Note>{note}</Note>}
    <Note>{session ? 'Waiting for the event card. Reconnect to load it.' : 'Join an event to open your card.'}</Note>
    <BigButton label="Live tournaments" onPress={() => router.replace('/event')} />
  </EventFrame>;
  const scorer = validResetVersion(event.resetVersion) && session.role === 'scorer' && !team.waitlist;
  const individual = event.format === 'stroke';
  const target = individual ? player ?? team.players.find(p => p.role === 'scorer')?.id : session.playerId;
  const row = event.rows.find(r => r.groupId === team.id && (!individual || r.playerId === target));
  const scores = mergeHoleScores(row?.holes ?? [], null, localEventScores(code, team.id, undefined, target, event.resetVersion));
  const start = team.startingHole;
  const hole = selected ?? currentPlayingHole(start, scores);
  const complete = scores.every(s => s != null);
  const par = event.pars[hole - 1]!;
  const resetVersion = event.resetVersion;
  const draftHere = draft && draft.hole === hole && draft.resetVersion === resetVersion && draft.playerId === (target ?? null)
    ? draft.strokes : null;
  const strokes = draftHere ?? scores[hole - 1] ?? par;
  const sponsor = event.logos.find(l => l.slot === 'hole' && l.hole === hole);
  const held = scorer ? resetScoresForReview() : [];
  const pending = scorer ? pendingMulligans(session) : [];
  const activeUses = pending?.filter(item => item.resetVersion === resetVersion) ?? [];
  const heldUses = pending?.filter(item => item.resetVersion === undefined || item.resetVersion < resetVersion) ?? [];
  const scope = [code, resetVersion, team.id, session.playerId];
  // Scramble scores stay on the team card. Only the mulligan changes owner.
  const pickUse = !individual && scorer && event.mulliganScope === 'player' && event.mulliganMax > 0;
  const useScope = JSON.stringify(scope);
  const useTarget = pickUse && usePlayer?.scope === useScope && team.players.some(p => p.id === usePlayer.id)
    ? usePlayer.id : target;
  const playerUses = event.mulligans?.find(m => m.groupId === team.id && m.playerId === useTarget)?.count ?? 0;
  const jump = (n: number | null) => { select(n); setDraft(null); report(''); };
  function save() {
    if (!scorer || !target || loadSession()?.token !== session?.token) return report('Reopen the current scorer card.');
    if (session?.format !== event?.format) return report('Reopen the current scorer card.');
    try {
      if (!queueEventScore(hole, strokes, undefined, target, resetVersion)) return report('Could not save this score.');
      const updated = [...scores];
      updated[hole - 1] = strokes;
      jump(nextUnscoredHole(hole, start, updated));
      report('Saved locally for hole ' + hole);
      refresh.current();
    } catch { report('Not saved. Check available storage and try again.'); }
  }
  async function mulligan(forHole: number, forPlayer: string, retryKey?: string) {
    if (busy || !scorer || version.current !== resetVersion) return;
    if (loadSession()?.token !== session?.token) return report('Reopen the current scorer card.');
    setBusy(true);
    try {
      const error = await postMulligan(forHole, resetVersion, retryKey, forPlayer);
      if (version.current !== resetVersion) return;
      report(error ?? 'Mulligan counted on hole ' + forHole);
      refresh.current();
    } catch { report('Check the board before retrying.'); }
    finally { setBusy(false); }
  }
  return <EventFrame>
    <Stack.Screen options={{ title: 'Event card' }} />
    <View style={{ backgroundColor: ink.navy, borderRadius: 18, padding: 16, gap: 6 }}>
      <Text style={{ color: ink.lime, fontWeight: '900' }}>{event.courseName} · {individual ? 'Stroke play' : 'Scramble'}</Text>
      <Text style={{ color: ink.card, fontSize: 21, fontWeight: '800' }}>{team.name}</Text>
      <Text style={{ color: ink.card }}>{event.name} · {start ? 'Start ' + startLabel(start, team.startWave) : 'Tee time'}</Text>
      <Text style={{ color: ink.card, fontWeight: '900', fontSize: 26 }}>Hole {hole} · Par {par}</Text>
      <Text style={{ color: ink.lime, fontSize: 18 }}>{complete ? recapSummary(scores.map((s,i) => ({strokes:s, par:event.pars[i]!, putts:null, fairway:null, gir:null}))).headline : thruHud(scores, event.pars) ?? 'Ready to play'}</Text>
    </View>
    {!complete&&<EventPick course={event.courseName} hole={hole}/>}
    {individual ? team.players.map(p => <BigButton key={p.id} label={p.name || 'Scorer'} tone={target === p.id ? 'lime' : 'navy'} onPress={() => { setPlayer(p.id); jump(null); }} />) : null}
    {!validResetVersion(event.resetVersion) && <Note>Reconnect to load the current round before scoring.</Note>}
    {held.map(item => <Note key={item.idempotencyKey}>
      {`Held · ${team.players.find(p => p.id === item.playerId)?.name ?? team.name} · Hole ${item.hole} · ${item.strokes ?? 'clear'}`}
    </Note>)}
    {held.length > 0 && <ConfirmAction label="Discard reviewed scores held by reset"
      scope={JSON.stringify([...scope, held.map(item => item.idempotencyKey)])}
      warning={`Delete ${held.length} held score entries for ${code} from this device? This cannot be undone.`} run={() => {
      if (loadSession()?.token !== session.token || version.current !== resetVersion) return;
      try {
        dismissResetScores(held.map(item => item.idempotencyKey));
        report('Reviewed scores discarded.');
        refresh.current();
      } catch { report('Could not discard. Check phone storage.'); }
    }} />}
    {!pending && <Note>Cannot read pending mulligans. Check this phone’s storage.</Note>}
    {pending?.some(item => item.resetVersion !== undefined && item.resetVersion > resetVersion) &&
      <Note>Newer round found. Refresh this card.</Note>}
    {heldUses.map(item => <Note key={item.idempotencyKey}>
      {`Held mulligan · hole ${item.hole} · ${item.resetVersion === undefined ? 'unknown round' : 'earlier round'}. Review with the event desk.`}
    </Note>)}
    {heldUses.length > 0 && <ConfirmAction label="Discard reviewed held mulligans"
      scope={JSON.stringify([...scope, heldUses.map(item => item.idempotencyKey)])}
      warning={`Delete ${heldUses.length} held mulligan records for ${code} from this device? Verify the ledger first. This cannot be undone.`}
      run={() => {
        if (version.current !== resetVersion) return;
        try {
          dismissHeldUses(session, resetVersion, heldUses.map(item => item.idempotencyKey));
          report('Reviewed mulligans discarded.');
          refresh.current();
        } catch { report('Could not discard. Check phone storage.'); }
      }} />}
    {!busy && activeUses.map(item => <BigButton key={item.idempotencyKey} tone="navy"
      label={'Retry pending mulligan · hole ' + item.hole + (individual || pickUse ? ' · ' + (team.players.find(p => p.id === item.playerId)?.name ?? 'player') : '')}
      onPress={() => void mulligan(item.hole, item.playerId!, item.idempotencyKey)} />)}
    {note ? <Note>{note}</Note> : null}
    {message ? <Text accessibilityLiveRegion="polite" style={{color: ink.navy}}>{message}</Text> : null}
    {complete && !selected ? <Note>{note ? 'Card complete on this device. Check sync before leaving.' : 'Card complete. Select any hole to review.'}</Note> : scorer ? <>
      <View style={{flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around'}}>
        {([-1,0,1] as const).map(delta => delta === 0 ? <Text key={delta} style={{color: ink.navy, fontSize: 36, fontWeight: '900'}}>{strokes}</Text> : <Pressable key={delta} accessibilityRole="button" accessibilityLabel={delta < 0 ? 'Subtract stroke' : 'Add stroke'}
          onPress={() => setDraft({ hole, playerId: target ?? null, resetVersion, strokes: Math.min(25, Math.max(1, strokes + delta)) })}
          style={{width: 56, height: 56, borderRadius: 28, backgroundColor: ink.navy, alignItems: 'center', justifyContent: 'center'}}>
          <Text style={{fontSize: 32, color: ink.card}}>{delta < 0 ? '−' : '+'}</Text>
        </Pressable>)}
      </View>
      <BigButton label={'Save ' + strokes + ' on hole ' + hole} tone="lime" onPress={save} />
      {pickUse && <>
        <Note>Choose the golfer using a mulligan. Scores stay with the team.</Note>
        {team.players.map(p => <BigButton key={p.id} label={p.name || 'Scorer'} tone={useTarget === p.id ? 'lime' : 'navy'}
          onPress={() => { setUsePlayer({ scope: useScope, id: p.id }); report(''); }} />)}
      </>}
      {event.mulliganScope === 'player' && event.mulliganMax > 0 && useTarget && <Note>
        {(team.players.find(p => p.id === useTarget)?.name || 'Player') + ' · ' + playerUses + '/' + event.mulliganMax + ' used. Button shows the team total.'}
      </Note>}
      {row && row.mulliganCap > 0 && useTarget && !busy && pending &&
        !pending.some(item => item.hole === hole && (item.resetVersion === undefined ||
          (item.resetVersion === resetVersion && item.playerId === useTarget))) ? <BigButton label={'Mulligan · ' + row.mulligansUsed + '/' + row.mulliganCap} tone="navy" onPress={() => void mulligan(hole, useTarget)} /> : null}
    </> : <Note>{team.waitlist ? 'Team on waitlist' : viewerScoreMessage(session.scorerName ?? 'the scorer')}</Note>}
    <BigButton label="Leaderboard" onPress={() => router.push('/event/' + code)} />
    <BigButton label="Cart glance" tone="navy" onPress={() => router.push('/event/' + code + '/glance')} />
    {sponsor ? <LogoMark logo={sponsor} /> : null}
    <View style={{flexDirection:'row', flexWrap:'wrap', gap:6}}>
      {shotgunOrder(start).map(n => <Pressable key={n} accessibilityRole="button" accessibilityLabel={'Review hole ' + n} onPress={() => jump(n)}
        style={{minWidth: 55, flexGrow:1, borderRadius:10, padding:9, backgroundColor:n === hole ? ink.lime : ink.card}}>
        <Text style={{color:ink.muted, textAlign:'center'}}>{n}</Text>
        <Text style={{color:ink.navy, textAlign:'center', fontWeight:'900'}}>{scores[n-1] ?? '–'}</Text>
      </Pressable>)}
    </View>
    <BigButton label="Home" tone="navy" onPress={() => router.replace('/')} />
  </EventFrame>;
}
