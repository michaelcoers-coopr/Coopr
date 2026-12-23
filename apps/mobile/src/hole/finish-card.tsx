import { useSnapshot } from '../golf';
import { bookFor, highlights, nextLine } from './banter';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useDisplayFace } from '../design/display-font';
import { celebrate } from '../haptics';
import { captureRecap } from '../games/recap-shot';
import { clearExpiredRecaps, shareRecapImage } from '../games/share-image';
import { downloadPng } from '../games/recap-bitmap';
import { shareFailure } from '../games/recap-preview';
import { type Recap, roundMoment, toParLabel } from './recap';

export function FinishCard({
  card,
  course,
  roundId,
  courseId,
}: {
  card: Recap;
  course: string;
  roundId?: string;
  courseId?: string;
}) {
  const { settings } = useSnapshot();
  const book = bookFor(settings, courseId ?? course, roundId ?? course);
  const { best, worst } = highlights(card, book);
  const line = nextLine(book, settings.tone ?? 'Needle', 'finish', 'finish');
  const display = useDisplayFace();
  const target = useRef<ComponentRef<typeof View>>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState(false);
  const partial = card.scored < card.rows.length;
  useEffect(() => {
    if (card.scored) void celebrate();
    if (Platform.OS !== 'web') void clearExpiredRecaps().catch(() => {});
  }, [card.scored]);

  async function share() {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const bytes = await captureRecap(target);
      if (!bytes?.length) throw new Error('No image');
      if (Platform.OS === 'web') {
        if (!downloadPng(bytes, 'coopr-round.png')) throw new Error('Download unavailable');
        setMessage('Image download requested.');
      } else if (Platform.OS === 'ios' || Platform.OS === 'android') {
        await shareRecapImage(bytes, Platform.OS);
      }
    } catch (error) {
      setMessage(
        shareFailure(error, false) === 'Sharing canceled.' ? 'Sharing canceled.' : 'Could not share. Try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={s.wrap}>
      <Text style={s.label}>{course}</Text>
      {preview && <Text style={s.copy}>Only the card below is shared.</Text>}
      <View collapsable={false} ref={target} style={s.card}>
        <Text style={s.label}>COOPR / {partial ? 'PARTIAL ROUND' : 'FINAL SCORE'}</Text>
        <Text style={[s.gross, { fontFamily: display }]}>{card.gross ?? '—'}</Text>
        {card.toPar != null && (
          <Text style={s.delta}>{card.toPar === 0 ? 'Even par' : toParLabel(card.toPar) + ' to par'}</Text>
        )}
        <Text style={s.copy}>
          {card.scored} of {card.rows.length} holes scored
        </Text>
        <View style={s.rule} />
        <Text style={s.delta}>{best}</Text>
        <Text style={s.copy}>{worst}</Text>
        {!!line && <Text style={[s.copy, { color: '#C5F45D' }]}>{line}</Text>}
      </View>
      {card.scored > 0 && (
        <>
          <Pressable
            accessibilityRole="button"
            style={s.button}
            disabled={busy}
            onPress={() => (preview ? void share() : setPreview(true))}
          >
            <Text style={s.delta}>
              {busy
                ? 'Preparing…'
                : !preview
                  ? 'Preview share card'
                  : Platform.OS === 'web'
                    ? 'Download card'
                    : 'Share card'}
            </Text>
          </Pressable>
          {preview && (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              style={s.button}
              onPress={() => {
                setPreview(false);
                setMessage('');
              }}
            >
              <Text style={s.copy}>Cancel</Text>
            </Pressable>
          )}
          {!!message && (
            <Text accessibilityLiveRegion="polite" style={s.copy}>
              {message}
            </Text>
          )}
        </>
      )}
      <Text style={s.label}>SCORECARD</Text>
    </View>
  );
}
const s = StyleSheet.create({
  wrap: { gap: 12, marginBottom: 8 },
  card: { padding: 14, backgroundColor: '#102947', gap: 6 },
  label: { color: '#BCCFE5', fontSize: 17, fontWeight: '800', letterSpacing: 0 },
  gross: { color: 'white', fontSize: 74 },
  delta: { color: '#BCED48', fontSize: 19, fontWeight: '800' },
  copy: { color: 'white', fontSize: 17 },
  rule: { height: 2, width: 42, marginVertical: 8, backgroundColor: '#BCED48' },
  button: {
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#496782',
  },
});
