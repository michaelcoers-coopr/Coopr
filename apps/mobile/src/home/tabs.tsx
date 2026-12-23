import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, font } from '@coopr/tokens';

const TABS = [
  { id: 'play', label: 'Play', href: '/' as const },
  { id: 'bag', label: 'Bag', href: '/bag' as const },
  { id: 'rounds', label: 'Rounds', href: '/rounds' as const },
  { id: 'more', label: 'Me', href: '/more' as const },
];

/** Shared navigation rows for the light utility screens. */
export function NavigationList({ children }: { children: ReactNode }) {
  return <View style={styles.list}>{children}</View>;
}

export function NavigationRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
      <Text style={styles.linkLabel}>{label}</Text>
      <Text accessible={false} style={styles.arrow}>›</Text>
    </Pressable>
  );
}

/** Play, Bag, Rounds and Me. Every other screen stays one step further in. */
export function AppTabs({ current, onReselect }: {
  current: 'bag' | 'play' | 'rounds' | 'more';
  onReselect?: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, current === 'play' && { backgroundColor: '#091B31', borderTopColor: '#294663' }, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {TABS.map((tab) => {
        const on = tab.id === current;
        return (
          <Pressable
            key={tab.id}
            accessibilityRole="button"
            accessibilityLabel={tab.id==='play'?'Play tab':tab.label}
            accessibilityState={{ selected: on }}
            aria-current={on ? 'page' : undefined}
            onPress={() => {
              if (on) onReselect?.();
              else router.replace(tab.href);
            }}
            accessibilityHint={on && onReselect ? 'Scroll to top' : undefined}
            style={({ pressed }) => [styles.hit, on && styles.selected, current === 'play' && on && { backgroundColor: '#BCED48' }, pressed && (on || current === 'play' ? styles.dim : styles.pressed)]}
          >
            <Text style={[styles.label, on && styles.on, current === 'play' && { color: on ? colors.navy : '#D1E0EE' }]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { overflow: 'hidden', borderRadius: 18, backgroundColor: colors.line, padding: 1, gap: 1 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.white },
  linkLabel: { flex: 1, color: colors.navy, fontFamily: font.family, fontWeight: '700', fontSize: 17 },
  arrow: { color: colors.muted, fontSize: 24, fontWeight: '600' },
  dim: { opacity: 0.8 },
  bar: {
    flexDirection: 'row',
    paddingHorizontal: 5,
    paddingTop: 6,
    gap: 2,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  pressed: { backgroundColor: colors.bg },
  selected: { backgroundColor: colors.navy },
  hit: { flex: 1, minWidth: 56, minHeight: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  label: { textAlign: 'center', color: colors.navy, fontFamily: font.family, fontSize: 17, fontWeight: '800' },
  on: { color: colors.white },
});
