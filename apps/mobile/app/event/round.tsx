import {EventPick} from '../../src/events/event-pick';
import { useCallback, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, Stack, useFocusEffect } from 'expo-router';
import { cachedPublicEvent, flushEventOutbox, loadPublicEvent, loadSession, localEventScores, outboxNote, POLL_MS, postMulligan, queueEventScore } from '../../src/events/client';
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
  const [selected, select] = useState<number | null>(null);
  const [player, setPlayer] = useState<string | null>(null);
  const [draft, setDraft] = useState<number | null>(null);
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
        await flushEventOutbox();
        const latest = await loadPublicEvent(code);
        if (active && latest) setEvent(latest);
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
  const team = event?.groups.find(g => g.id === session?.groupId);
  if (!session || !team || !event) return <EventFrame>
    <Note>{session ? 'Waiting for the event card. Reconnect to load it.' : 'Join an event to open your card.'}</Note>
    <BigButton label="Live tournaments" onPress={() => router.replace('/event')} />
  </EventFrame>;
  const scorer = session.role === 'scorer' && !team.waitlist;
  const individual = event.format === 'stroke';
  const target = individual ? player ?? team.players.find(p => p.role === 'scorer')?.id : session.playerId;
  const row = event.rows.find(r => r.groupId === team.id && (!individual || r.playerId === target));
  const scores = mergeHoleScores(row?.holes ?? [], null, localEventScores(code, team.id, undefined, target));
  const start = team.startingHole;
  const hole = selected ?? currentPlayingHole(start, scores);
  const complete = scores.every(s => s != null);
  const par = event.pars[hole - 1]!;
  const strokes = draft ?? scores[hole - 1] ?? par;
  const sponsor = event.logos.find(l => l.slot === 'hole' && l.hole === hole);
  const note = outboxNote();
  const jump = (n: number | null) => { select(n); setDraft(null); report(''); };
  function save() {
    if (!scorer || !target) return;
    try {
      if (!queueEventScore(hole, strokes, undefined, target)) return report('Could not save this score.');
      const updated = [...scores];
      updated[hole - 1] = strokes;
      jump(nextUnscoredHole(hole, start, updated));
      report('Saved hole ' + hole);
      refresh.current();
    } catch { report('Not saved. Check available storage and try again.'); }
  }
  async function mulligan() {
    if (busy) return;
    setBusy(true);
    try {
      const error = await postMulligan(hole);
      report(error ?? 'Mulligan counted');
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
    {note ? <Note>{note}</Note> : null}
    {message ? <Text accessibilityLiveRegion="polite" style={{color: ink.navy}}>{message}</Text> : null}
    {complete && !selected ? <Note>{note ? 'Card complete on this device. Check sync before leaving.' : 'Card complete. Select any hole to review.'}</Note> : scorer ? <>
      <View style={{flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around'}}>
        {([-1,0,1] as const).map(delta => delta === 0 ? <Text key={delta} style={{color: ink.navy, fontSize: 36, fontWeight: '900'}}>{strokes}</Text> : <Pressable key={delta} accessibilityRole="button" accessibilityLabel={delta < 0 ? 'Subtract stroke' : 'Add stroke'}
          onPress={() => setDraft(Math.min(25, Math.max(1, strokes + delta)))}
          style={{width: 56, height: 56, borderRadius: 28, backgroundColor: ink.navy, alignItems: 'center', justifyContent: 'center'}}>
          <Text style={{fontSize: 32, color: ink.card}}>{delta < 0 ? '−' : '+'}</Text>
        </Pressable>)}
      </View>
      <BigButton label={'Save ' + strokes + ' on hole ' + hole} tone="lime" onPress={save} />
      {row && row.mulliganCap > 0 ? <BigButton label={'Mulligan · ' + row.mulligansUsed + '/' + row.mulliganCap} tone="navy" onPress={() => void mulligan()} /> : null}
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
