import { type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { CARD_PLATE } from './model';

/**
 * One dark blur for the on-course shell. Web uses a backdrop filter.
 * Native uses a single BlurView. The navy wash sits above the blur and
 * under the type, so the text is never painted by the blur view.
 */
export function Frost({ children, style, wash = CARD_PLATE }: { children?: ReactNode; style?: StyleProp<ViewStyle>; wash?: string }) {
  return (
    <View style={[styles.plate, style]}>
      {Platform.OS === 'web' ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.webBlur]} />
      ) : (
        <BlurView pointerEvents="none" intensity={28} tint="dark" style={StyleSheet.absoluteFill} />
      )}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.wash, { backgroundColor: wash }]} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  plate: { overflow: 'hidden', backgroundColor: 'transparent', borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)' },
  wash: { backgroundColor: CARD_PLATE },
  webBlur: { backgroundColor: 'transparent', backdropFilter: 'blur(18px)' } as ViewStyle,
});
