import { Pressable, Text } from 'react-native';
import { router, Stack } from 'expo-router';
import { colors } from '@coopr/tokens';

export default function EventLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.white },
        headerTintColor: colors.navy,
        headerTitleStyle: { color: colors.navy },
        contentStyle: { backgroundColor: '#F7F5F2' },
        headerLeft: ({ canGoBack }) =>
          canGoBack ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={{ minWidth: 56, minHeight: 56, justifyContent: 'center', paddingHorizontal: 8 }}>
              <Text style={{ color: colors.navy, fontSize: 17, fontWeight: '800' }}>‹ Back</Text>
            </Pressable>
          ) : null,
      }}
    />
  );
}
