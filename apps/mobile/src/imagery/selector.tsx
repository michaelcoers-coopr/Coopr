import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, font, signal } from '@coopr/tokens';
import type { ImageryView } from './resolve';
import type { ViewChoice } from './views';

const LABEL: Record<ImageryView, string> = {
  cinematic: "Caddie's Eye",
  tactical: 'Tactical',
};

/** Pill above the picture. Shown only when the hole has two different plates. */
export function ViewSelector({ choice, selected, onSelect, top }: { choice: ViewChoice; selected: ImageryView | null; onSelect: (view: ImageryView) => void; top?: number }) {
  const insets = useSafeAreaInsets();
  if (!choice.showSelector) return null;
  return (
    <View style={[styles.bar, { top: top ?? insets.top + 168 }]} pointerEvents="box-none">
      <View style={styles.pill} accessibilityRole="tablist">
        {choice.available.map((view) => {
          const on = view === selected;
          return (
            <Pressable
              key={view}
              accessibilityRole="tab"
              accessibilityLabel={LABEL[view]}
              accessibilityState={{ selected: on }}
              aria-selected={on}
              onPress={() => onSelect(view)}
              style={[styles.hit, on ? styles.on : null]}
            >
              <Text style={[styles.label, on ? styles.labelOn : null]}>{LABEL[view]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 5 },
  pill: { flexDirection: 'row', backgroundColor: colors.navy, borderRadius: 28, padding: 4 },
  hit: { minHeight: 56, minWidth: 120, paddingHorizontal: 16, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  on: { backgroundColor: signal.go },
  label: { color: colors.white, fontFamily: font.family, fontSize: 16 },
  labelOn: { color: colors.navy },
});
