import {highCedarsCourse,auburnCourse} from '@coopr/course';
import {stockCall} from '@coopr/engine';
import {useNumbers} from '../../../src/golf';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { usePlayLocation } from '../../../src/use-play-location';
import { router, Stack, useLocalSearchParams } from 'expo-router';

import { useDisplayFace } from '../../../src/design/display-font';
import { auburnHoleCard } from '../../../src/events/auburn-card';
import { loadPublicEvent, loadSession, localEventScores } from '../../../src/events/client';

import { cartGlance } from '../../../src/events/glance';
import { glanceGreenYards } from '../../../src/events/green';
import { eventStamp } from '../../../src/events/stamp';
import type { PublicEvent } from '../../../src/events/types';
import { courseKeyForName } from '../../../src/courses/pick';
import { BigButton, EventFrame, Note } from '../../../src/events/ui';

/** Cart glance. The hole in hand, the team, and the place. The board is one tap. */
export default function CartGlanceScreen() {
  const params = useLocalSearchParams<{ code?: string }>();
  const code = typeof params.code === 'string' ? params.code.toUpperCase() : '';
  const display = useDisplayFace();
  const session = loadSession();
  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [gps, setGps] = useState(false);
  useEffect(() => {
    if (!code) return;
    let stop = false;
    const refresh = () => void loadPublicEvent(code).then((next) => {
      if (!stop) setEvent(next);
    });
    refresh();
    const timer = setInterval(refresh, 5000);
    return () => {
      clearInterval(timer);
      stop = true;
    };
  }, [code]);
  const joinedId = session?.code === code ? session.groupId : null;
  const groupId = joinedId ?? picked;
  const glance = event && groupId
    ? cartGlance(event, groupId, eventStamp(event), {
        holes: null,
        currentHole: null,
        outbox: localEventScores(code, groupId, undefined, event.format === 'stroke'
          ? event.rows.find(r => r.groupId === groupId)?.playerId ?? undefined : undefined),
      })
    : null;
  const courseKey = courseKeyForName(event?.courseName);
  const allowed = !!glance && !glance.finished;
  const { player: here } = usePlayLocation(glance?.hole ?? 1, 'practice', gps && allowed);
  const yards = glance && courseKey ? glanceGreenYards(courseKey, glance.hole, here) : null;
  const {active}=useNumbers();
  const teeYards=courseKey&&glance?(event?.courseName.toLowerCase().includes('auburn')?auburnCourse:highCedarsCourse).holes[glance.hole-1]?.yards.white:null;
  const call=stockCall(active,yards?.center??teeYards??0,!yards);
  const card = glance && event?.courseName.includes('Auburn') ? auburnHoleCard(glance.hole) : null;
  return (
    <EventFrame>
      <Stack.Screen options={{ title: 'Hole' }} />
      {!groupId ? (
        <>
          <Text style={{ color: '#0B1F3A', fontFamily: display, fontSize: 40, lineHeight: 44 }}>{event?.name ?? 'Hole'}</Text>
          <Note>Join your team, or pick one, before this cart shows a score.</Note>
          <BigButton label="Join this event" onPress={() => router.push(`/event/join?code=${code}`)} />
          {(event?.groups ?? []).map((group) => (
            <BigButton key={group.id} label={group.name} tone="navy" onPress={() => setPicked(group.id)} />
          ))}
        </>
      ) : (
        <>
          <Text style={{ color: '#0B1F3A', fontSize: 13, fontWeight: '800' }}>{glance?.finished ? 'ROUND' : 'HOLE'}</Text>
          <Text style={{ color: '#0B1F3A', fontFamily: display, fontSize: glance?.finished ? 40 : 64, lineHeight: glance?.finished ? 44 : 64 }}>{glance?.finished ? 'FINISHED' : glance?.hole ?? '—'}</Text>
          <Text style={{ color: '#0B1F3A', fontSize: 18, fontWeight: '800' }}>{glance?.team ?? ''}</Text>
          {glance?.start ? <Note>{`Starts ${glance.start}`}</Note> : null}
          {allowed&&call&&<View style={{padding:14,backgroundColor:'#0B1F3A',borderRadius:14}}>
           <Text style={{fontSize:17,color:'white'}}>{yards?'GPS · center':'Tee plan · white card yardage'} · {yards?.center??teeYards} yd</Text>
           <Text style={{fontSize:34,color:'#C5F45D',fontWeight:'800'}}>{call.label}</Text>
           <Text style={{fontSize:17,color:'white'}}>{call.aim} · {call.yards} yd {call.basis}</Text>
          </View>}
          {!allowed ? null : (
            <>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Yard label="F" value={yards ? String(yards.front) : ''} face={display} />
                <Yard label="C" value={yards ? String(yards.center) : ''} face={display} />
                <Yard label="B" value={yards ? String(yards.back) : ''} face={display} />
              </View>
              <Note>{yards ? 'Estimated · © OpenStreetMap contributors' : 'Use location to see the distance from your ball to the green.'}</Note>
            </>
          )}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Score label="GROSS" value={glance?.gross == null ? '—' : String(glance.gross)} face={display} />
            <Score label="TO PAR" value={glance?.toPar ?? '—'} face={display} tone={glance?.toPar.startsWith('+') ? '#C8102E' : '#0B1F3A'} />
            <Score label="PLACE" value={glance ? glance.rank : '—'} face={display} />
          </View>
          <BigButton label="Leaderboard" onPress={() => router.push(`/event/${code}`)} />
          {allowed ? <BigButton label={gps ? 'Stop cart GPS' : 'Use GPS for green distances'} onPress={() => setGps(!gps)} /> : null}
          {card && allowed ? (
            <View style={{ gap: 4 }}>
              <Text style={{ color: '#0B1F3A', fontSize: 18, fontWeight: '800' }}>{`Par ${card.par ?? '—'}`}</Text>
              <Text style={{ color: '#0B1F3A', fontSize: 18, fontWeight: '800' }}>{`Men's handicap ${card.strokeIndex ?? '—'}`}</Text>
              <Text style={{ color: '#0B1F3A', fontSize: 18, fontWeight: '800' }}>{`Blue ${card.blue ?? '—'}`}</Text>
              <Text style={{ color: '#0B1F3A', fontSize: 18, fontWeight: '800' }}>{`White ${card.white ?? '—'}`}</Text>
              <Text style={{ color: '#0B1F3A', fontSize: 18, fontWeight: '800' }}>{`Gold ${card.gold ?? '—'}`}</Text>
              <Note>{card.teeNote}</Note>

              {card.waterNote ? <Note>{card.waterNote}</Note> : null}
            </View>
          ) : null}
          {joinedId ? null : (
            <Pressable accessibilityRole="button" accessibilityLabel="Pick a different team" onPress={() => setPicked(null)} style={{ minHeight: 56, justifyContent: 'center' }}>
              <Text style={{ color: '#0B1F3A', fontSize: 17, fontWeight: '800' }}>Pick a different team</Text>
            </Pressable>
          )}
        </>
      )}
    </EventFrame>
  );
}

function Yard({ label, value, face }: { label: string; value: string; face: string }) {
  return (
    <View style={{ flex: 1, minHeight: 56, borderRadius: 16, backgroundColor: '#0B1F3A', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '800' }}>{label}</Text>
      <Text style={{ color: '#FFFFFF', fontFamily: face, fontSize: 28, lineHeight: 32 }}>{value}</Text>
    </View>
  );
}

function Score({ label, value, face, tone = '#0B1F3A' }: { label: string; value: string; face: string; tone?: string }) {
  return (
    <View style={{ flex: 1, minHeight: 72, alignItems: 'center' }}>
      <Text style={{ color: '#0B1F3A', fontSize: 13, fontWeight: '800' }}>{label}</Text>
      <Text style={{ color: tone, fontFamily: face, fontSize: 40, lineHeight: 44 }}>{value}</Text>
    </View>
  );
}
