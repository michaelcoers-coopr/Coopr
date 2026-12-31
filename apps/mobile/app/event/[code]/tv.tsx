import { useEffect, useState } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useDisplayFace } from '../../../src/design/display-font';
import { boardAgeLabel, loadPublicBoard, POLL_MS } from '../../../src/events/client';
import { COUNTBACK_NOTE, contestLine, contestWinnerLines, formatToPar, rankLabel, tvBoardMetrics, tvLines } from '../../../src/events/scoring';
import { startLabel } from '../../../src/events/starts';
import { eventStamp } from '../../../src/events/stamp';
import { LogoMark } from '../../../src/events/ui';
import type { PublicEvent } from '../../../src/events/types';

const navy = '#0B1F3A';
const lime = '#8AC926';
const white = '#FFFFFF';

/** Clubhouse screen. High contrast, auto-scroll, rotating sponsor marks. No tap-through ads. */
export default function TvBoard() {
  const params = useLocalSearchParams<{ code?: string }>();
  const code = typeof params.code === 'string' ? params.code.toUpperCase() : '';
  const display = useDisplayFace();
  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [staleNote, setStaleNote] = useState<string | null>(null);
  const [logoIndex, setLogoIndex] = useState(0);
  const [shift, setShift] = useState(0);

  useEffect(() => {
    if (!code) return;
    let stop = false;
    const tick = async () => {
      const next = await loadPublicBoard(code);
      if (stop) return;
      if (next.event) {
        setEvent(next.event);
        setStaleNote(next.stale ? boardAgeLabel(next.ageMs) : null);
      }
    };
    void tick();
    const id = setInterval(() => void tick(), POLL_MS);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [code]);

  const logos = event?.logos.filter((logo) => logo.slot !== 'library') ?? [];
  const lined = tvLines(event?.rows ?? [], shift);

  useEffect(() => {
    const id = setInterval(() => setLogoIndex((value) => value + 1), 8000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const id = setInterval(() => setShift((value) => value + 1), 4000);
    return () => clearInterval(id);
  }, []);

  const accent = event?.accent ?? lime;
  const { width, height } = useWindowDimensions();
  const fit = tvBoardMetrics(width, height);
  const title = event?.logos.find((item) => item.slot === 'title') ?? null;
  const closest = contestLine('Closest to the pin', event?.contests.closestToPin ?? []);
  const drive = contestLine('Longest drive', event?.contests.longestDrive ?? []);
  const logo = logos.length > 0 ? logos[logoIndex % logos.length] ?? null : null;
  const winners = lined.final ? contestWinnerLines(event ?? { contestsLocked: false, contestAwards: [] }) : [];
  const ordered = [...lined.pinned, ...lined.spinning].slice(0, fit.rows);
  const detail = (row: (typeof ordered)[number]) => `${row.startingHole ? `Starts ${startLabel(row.startingHole, row.startWave)} · ` : ''}${row.waitlist ? 'Waitlist' : row.thru === 0 ? 'Not started' : `Thru ${row.thru}`}${row.mulliganCap > 0 ? ` · Mulligans ${row.mulligansUsed}/${row.mulliganCap}` : ''}`;

  return (
    <View style={{ flex: 1, backgroundColor: navy }}>
      <Stack.Screen options={{ headerShown: false, title: 'TV' }} />
      <View style={{ height: fit.header, paddingHorizontal: fit.pad, backgroundColor: accent, justifyContent: 'flex-start', overflow: 'hidden' }}>
        <Text numberOfLines={1} style={{ height: fit.title, color: navy, fontFamily: display, fontSize: fit.title, lineHeight: fit.title }}>{event?.name ?? code}</Text>
        <Text numberOfLines={1} style={{ height: fit.line, color: navy, fontSize: fit.line, lineHeight: fit.line, fontWeight: '800' }}>{[event?.charityName ?? 'LIVE', event ? eventStamp(event) : '', title ? `Presented by ${title.name}` : ''].filter(Boolean).join(' · ')}</Text>
        {winners.length > 0 ? <Text numberOfLines={2} style={{ height: fit.line * 2, color: navy, fontSize: fit.line, lineHeight: fit.line, fontWeight: '800' }}>{winners.join(' · ')}</Text> : null}
        {lined.final ? <Text numberOfLines={1} style={{ height: fit.line, color: navy, fontSize: fit.line, lineHeight: fit.line, fontWeight: '700' }}>{COUNTBACK_NOTE}</Text> : null}
        {!lined.final && (closest || drive) ? <Text numberOfLines={1} style={{ height: fit.line, color: navy, fontSize: fit.line, lineHeight: fit.line, fontWeight: '700' }}>{[closest, drive].filter(Boolean).join(' · ')}</Text> : null}
        {lined.pages > 1 || lined.yetToStart > 0 ? <Text numberOfLines={1} style={{ height: fit.line, color: navy, fontSize: fit.line, lineHeight: fit.line, fontWeight: '800' }}>{[lined.pages > 1 ? `Page ${lined.page + 1} of ${lined.pages}` : '', lined.yetToStart > 0 ? `${lined.yetToStart} teams yet to start` : ''].filter(Boolean).join(' · ')}</Text> : null}
        {logo && fit.header >= 280 ? <LogoMark logo={logo} height={Math.max(16, fit.line)} /> : null}
      </View>
      {staleNote ? <Text style={{ color: white, backgroundColor: navy, paddingHorizontal: fit.pad, paddingVertical: 4, fontSize: Math.max(12, fit.line), fontWeight: '800' }}>{staleNote}</Text> : null}
      <View style={{ height: fit.row * fit.rows, paddingHorizontal: fit.pad, justifyContent: 'flex-start' }}>
        {ordered.map((row) => (
          <View key={row.key} style={{ height: fit.row, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ width: fit.rankWidth, color: white, fontFamily: display, fontSize: fit.rank, lineHeight: fit.rank + 2 }}>{rankLabel(row.rank, event?.rows ?? ordered)}</Text>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: white, fontSize: fit.name, lineHeight: fit.name + 2, fontWeight: '800' }}>{row.name}</Text>
              <Text numberOfLines={1} style={{ color: white, fontSize: Math.max(11, fit.line - 2) }}>{detail(row)}</Text>
            </View>
            <Text style={{ width: fit.scoreWidth, textAlign: 'right', color: row.toPar != null && row.toPar > 0 ? '#C8102E' : row.toPar != null && row.toPar < 0 ? accent : white, fontFamily: display, fontSize: fit.score, lineHeight: fit.score + 2 }}>{formatToPar(row.toPar)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
