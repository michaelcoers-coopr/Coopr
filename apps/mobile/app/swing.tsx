import { useEffect, useRef } from 'react';
import { View, Text, Pressable, Platform } from 'react-native';
import { Stack, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { adviceMode } from '@coopr/engine';
import { useLocalStore } from '../src/local-store';
import { useActiveAdvicePolicy } from '../src/round-policy';
import { individualCarries, transact, type Command } from '../src/swing/journal';
import { journalStore } from '../src/swing/storage';
import Review from '../src/swing/review';

function Swing() {
  const { clubs, profiles, shots } = useLocalStore();
  const available = adviceMode(useActiveAdvicePolicy()) === 'practice';
  const carries = available ? individualCarries(clubs, shots) : [];
  async function ledger(command: Command) {
    return available ? transact(journalStore, command, carries) : null;
  }
  const cache = useRef<File | null>(null);
  function clear() {
    const f = cache.current;
    cache.current = null;
    if (f?.exists) f.delete();
  }
  useEffect(() => () => clear(), []);
  async function share(ext: string, chunk: string, first: boolean, last: boolean) {
    if (!available || !['pdf', 'mp4'].includes(ext) || chunk.length > 270000 || !/^[A-Za-z0-9+/]+=*$/.test(chunk))
      throw Error('Invalid export');
    if (first) {
      clear();
      if (!(await isAvailableAsync())) throw Error('Sharing is unavailable.');
      cache.current = new File(Paths.cache, 'COOPR-swing-' + Date.now() + '.' + ext);
      cache.current.create();
    }
    const f = cache.current;
    if (!f || !f.uri.endsWith('.' + ext) || f.size > 16000000) throw Error('Export unavailable.');
    await f.write(chunk, { encoding: 'base64', append: !first });
    if (last) {
      try {
        await shareAsync(f.uri, {
          mimeType: ext === 'pdf' ? 'application/pdf' : 'video/mp4',
          dialogTitle: 'Share swing review',
        });
      } finally {
        clear();
      }
    }
  }
  const bag = clubs.map((c) => {
    const p = profiles
      .filter(
        (p) =>
          p.clubId === c.id && p.environment === 'simulator' && p.metric === 'carry' && !p.reported && !p.blended,
      )
      .sort((a, b) => b.sampleSize - a.sampleSize)[0];
    return { label: c.label, carry: p?.p50 ?? null };
  });
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#091a30' }}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/more'))}
          style={{ minHeight: 56, minWidth: 68, justifyContent: 'center' }}
        >
          <Text style={{ color: 'white', fontSize: 17 }}>‹ Back</Text>
        </Pressable>
        <Text style={{ color: 'white', fontSize: 18, fontWeight: '700' }}>Swing Lab 2.1</Text>
      </View>
      {available ? (
        <Review
          bag={bag}
          shots={carries}
          ledger={ledger}
          native={Platform.OS !== 'web'}
          share={share}
          dom={{
            useExpoDOMWebView: false,
            allowsInlineMediaPlayback: true,
            style: { flex: 1, backgroundColor: '#091a30' },
            mediaPlaybackRequiresUserAction: true,
          }}
        />
      ) : (
        <Text style={{ color: 'white', padding: 24, fontSize: 18 }}>
          Swing review is available after your restricted round.
        </Text>
      )}
    </SafeAreaView>
  );
}

export default function FounderRoute() {
  return process.env.EXPO_PUBLIC_FOUNDER_TOOLS === '1' ? <Swing /> : null;
}
