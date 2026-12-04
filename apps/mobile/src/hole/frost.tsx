import { type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { CARD_PLATE } from './model';

/**
 * Light plate only. A native blur view composites above its siblings on iOS
 * and, once the dark Home glass has been on screen, can cover this plate with
 * an opaque blue field. The white plate is the whole surface.
 */
export function Frost({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.plate, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  plate: { overflow: 'hidden', backgroundColor: CARD_PLATE },
});
