import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useDisplayFace } from '../../../src/design/display-font';
import { auburnHoleCard } from '../../../src/events/auburn-card';
import { loadPublicEvent, loadSession } from '../../../src/events/client';
import { cartGlance } from '../../../src/events/glance';
import { eventStamp } from '../../../src/events/stamp';
import type { PublicEvent } from '../../../src/events/types';
import { BigButton, EventFrame, Note } from '../../../src/events/ui';

/** Cart glance. One screen for the hole, the team, and the place. The board is one tap. */
export default function CartGlanceScreen() {
  const params = useLocalSearchParams<{ code?: string }>();
  const code = typeof params.code === 'string' ? params.code.toUpperCase() : '';
  const display = useDisplayFace();
  const session = loadSession();
  const [event, setEvent] = useState<PublicEvent | null>(null);
  useEffect(() => {
    if (!code) return;
    let stop = false;
    void loadPublicEvent(code).then((next) => {
      if (!stop) setEvent(next);
    });
    return () => {
      stop = true;
    };
  }, [code]);
  const groupId = session?.code === code ? session.groupId : event?.groups[0]?.id ?? null;
  const glance = event ? cartGlance(event, groupId, eventStamp(event)) : null;
  const holeNumber = event?.groups.find((group) => group.id === groupId)?.startingHole ?? 1;
  const card = event?.courseName.includes('Auburn') ? auburnHoleCard(holeNumber) : null;
  return (
    <EventFrame>
      <Stack.Screen options={{ title: 'Hole' }} />
      <Text style={{ color: '#0B1F3A', fontFamily: display, fontSize: 40, lineHeight: 44 }}>{glance?.eventName ?? 'Hole'}</Text>
      {glance ? <Note>{glance.stamp}</Note> : <Note>Loading the hole.</Note>}
      <Text style={{ color: '#0B1F3A', fontSize: 22, fontWeight: '800' }}>{glance?.team ?? ''}</Text>
      {glance?.start ? <Text style={{ color: '#0B1F3A', fontSize: 18, fontWeight: '700' }}>{`Starts ${glance.start}`}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Yard label="F" value="—" face={display} />
        <Yard label="C" value="—" face={display} />
        <Yard label="B" value="—" face={display} />
      </View>
      <Note>Front, center, and back are estimated from the map when the phone is on the hole. Not a survey.</Note>
      {card ? (
        <View style={{ gap: 4 }}>
          <Text style={{ color: '#0B1F3A', fontFamily: display, fontSize: 28 }}>{`Par ${card.par ?? '—'} · Hcp ${card.strokeIndex ?? '—'}`}</Text>
          <Text style={{ color: '#0B1F3A', fontSize: 18, fontWeight: '800' }}>{`Blue ${card.blue ?? '—'} · White ${card.white ?? '—'} · Gold ${card.gold ?? '—'}`}</Text>
          <Note>{card.teeNote}</Note>
          <Note>{card.layupNote}</Note>
          {card.waterNote ? <Note>{card.waterNote}</Note> : null}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Text style={{ color: '#0B1F3A', fontFamily: display, fontSize: 48, lineHeight: 52 }}>{glance?.gross ?? '—'}</Text>
        <Text style={{ color: glance?.toPar.startsWith('+') ? '#C8102E' : '#8AC926', fontFamily: display, fontSize: 48, lineHeight: 52 }}>{glance?.toPar ?? '—'}</Text>
        <Text style={{ color: '#0B1F3A', fontFamily: display, fontSize: 48, lineHeight: 52 }}>{glance ? `#${glance.rank}` : '#—'}</Text>
      </View>
      <BigButton label="Leaderboard" onPress={() => router.push(`/event/${code}`)} />
    </EventFrame>
  );
}

function Yard({ label, value, face }: { label: string; value: string; face: string }) {
  return (
    <View style={{ flex: 1, minHeight: 88, borderRadius: 16, backgroundColor: '#0B1F3A', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '800' }}>{label}</Text>
      <Text style={{ color: '#FFFFFF', fontFamily: face, fontSize: 40, lineHeight: 44 }}>{value}</Text>
    </View>
  );
}
