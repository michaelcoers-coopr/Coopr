import { type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { FROST_ALPHA } from './model';

const FROST = `rgba(255,255,255,${FROST_ALPHA})`;

/** Light glass. Blur where the platform has it; the white plate is the readable fallback. */
export function Frost({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.plate, style]}>
      {Platform.OS === 'web' ? null : <BlurView pointerEvents="none" intensity={32} tint="light" style={StyleSheet.absoluteFill} />}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.fallback]} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  plate: { overflow: 'hidden' },
  fallback: { backgroundColor: FROST },
});
