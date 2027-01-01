import 'react-native-reanimated';
import { useEffect } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { Stack, router, useSegments, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colors } from '@coopr/tokens';
import { DisplayFontProvider } from '../src/design/display-font';
import { BagScanProvider } from '../src/bag-scan/session';
import { LocalStoreProvider } from '../src/local-store';
import { rememberScreen } from '../src/screen-name';
import { useSnapshot } from '../src/golf';
import { applyCaddieTalkVoice } from '../src/speech/voice-provider';
import { parseCaddieTalk } from '../src/speech/uncle-dan/talk-mode';
import { AppErrorBoundary } from '../src/app-error-boundary';
import { CrashRecovery } from '../src/crash-recovery';
import { installErrorCapture } from '../src/error-capture';
import { reportCaughtError } from '../src/error-reporter';

SplashScreen.preventAutoHideAsync().catch(() => {
  // Web has no native splash. The launch view below covers that gap.
});

function LaunchScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: '#0A1020' }}>
      <Image
        accessibilityLabel="COOPR"
        source={require('../assets/brand/splash.png')}
        resizeMode="contain"
        style={{ width: '100%', height: '100%' }}
      />
    </View>
  );
}

function CaddieTalkVoice() {
  const { settings } = useSnapshot();
  useEffect(() => {
    applyCaddieTalkVoice(parseCaddieTalk(settings.caddieTalk));
  }, [settings.caddieTalk]);
  return null;
}

function RememberScreen() {
  const segments = useSegments();
  const name = segments.join('/') || 'Home';
  useEffect(() => {
    rememberScreen(name);
  }, [name]);
  return null;
}

function HideSplash() {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);
  return null;
}

function SavedDataError({ retry }: { retry: () => void }) {
  return <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#0A1020', gap: 20 }}>
    <HideSplash />
    <Text accessibilityRole="alert" style={{ color: 'white', fontSize: 22, fontWeight: '700' }}>Your saved data could not be loaded.</Text>
    <Text style={{ color: 'white', fontSize: 17, lineHeight: 25 }}>Your existing saved data has not been replaced. Try loading it again before continuing.</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Retry loading" onPress={retry} style={{ padding: 18, minHeight: 56, borderRadius: 14, backgroundColor: 'white' }}>
      <Text style={{ color: '#0A1020', fontSize: 18, fontWeight: '700' }}>Retry loading</Text>
    </Pressable>
  </View>;
}

function InstallErrorCapture() {
  useEffect(() => {
    installErrorCapture();
  }, []);
  return null;
}

/** Expo Router swaps the failed route for this screen. Retry reloads from saved data. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    void reportCaughtError(error, 'boundary').catch(() => {});
  }, [error]);
  return (
    <CrashRecovery
      retry={() => {
        void retry();
      }}
      goHome={() => {
        router.replace('/');
        void retry();
      }}
    />
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <DisplayFontProvider>
        <AppErrorBoundary>
        <LocalStoreProvider fallback={<LaunchScreen />} loadError={(retry) => <SavedDataError retry={retry} />}>
          <BagScanProvider>
          <HideSplash />
          <CaddieTalkVoice />
          <RememberScreen />
          <InstallErrorCapture />
          <StatusBar style="dark" />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: colors.bg },
              headerTintColor: colors.navy,
              headerTitleStyle: { fontWeight: '800', fontSize: 20 },
              headerShadowVisible: false,
              contentStyle: { backgroundColor: colors.bg },
              title: 'COOPR',
            }}
          >
            <Stack.Screen name="event" options={{ headerShown: false }} />
            <Stack.Screen name="auburn/index" options={{ headerShown: false, headerBackVisible: false }} />
            <Stack.Screen name="auburn/play" options={{ headerShown: false, headerBackVisible: false }} />
            <Stack.Screen name="cedars/index" options={{ headerShown: false, headerBackVisible: false }} />
            <Stack.Screen name="cedars/play" options={{ headerShown: false, headerBackVisible: false }} />
            <Stack.Screen name="bag" options={{ headerShown: false, contentStyle: { backgroundColor: '#0B1F3A' } }} />
            <Stack.Screen name="analysis" options={{ headerShown: false, contentStyle: { backgroundColor: '#0B1F3A' } }} />
            <Stack.Screen name="games" options={{ headerShown: false, contentStyle: { backgroundColor: '#0B1F3A' } }} />
          </Stack>
          </BagScanProvider>
        </LocalStoreProvider>
        </AppErrorBoundary>
      </DisplayFontProvider>
    </SafeAreaProvider>
  );
}
