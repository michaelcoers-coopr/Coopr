import { Pressable, Text, View } from 'react-native';

/** Friendly recovery. Does not clear a saved round. */
export function CrashRecovery({ retry, goHome }: { retry: () => void; goHome: () => void }) {
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#0A1020', gap: 20 }}>
      <Text accessibilityRole="alert" style={{ color: 'white', fontSize: 22, fontWeight: '700' }}>
        Something went wrong
      </Text>
      <Text style={{ color: 'white', fontSize: 17, lineHeight: 25 }}>
        COOPR hit a problem on this screen. Your saved round is still on this phone.
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Try again"
        onPress={retry}
        style={{ padding: 18, minHeight: 56, borderRadius: 14, backgroundColor: 'white' }}
      >
        <Text style={{ color: '#0A1020', fontSize: 18, fontWeight: '700' }}>Try again</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Go home"
        onPress={goHome}
        style={{ padding: 18, minHeight: 56, borderRadius: 14, backgroundColor: '#1B2A4A' }}
      >
        <Text style={{ color: 'white', fontSize: 18, fontWeight: '700' }}>Go home</Text>
      </Pressable>
    </View>
  );
}
