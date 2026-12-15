import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, font } from '@coopr/tokens';

const TABS = [
  { id: 'play', label: 'Play', href: '/' as const },
  { id: 'rounds', label: 'Rounds', href: '/rounds' as const },
  { id: 'more', label: 'More', href: '/more' as const },
];

/** Play, Rounds, More. Every other screen stays one step further in. */
export function AppTabs({ current }: { current: 'play' | 'rounds' | 'more' }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {TABS.map((tab) => {
        const on = tab.id === current;
        return (
          <Pressable
            key={tab.id}
            accessibilityRole="button"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: on }}
            aria-current={on ? 'page' : undefined}
            onPress={() => {
              if (!on) router.replace(tab.href);
            }}
            style={styles.hit}
          >
            <Text style={[styles.label, on && styles.on]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  hit: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.muted, fontFamily: font.family, fontSize: 15, fontWeight: '800' },
  on: { color: colors.navy },
});
