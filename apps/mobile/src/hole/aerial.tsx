import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { aerialPhotoCredit, aerialView } from '../aerial/project';
import { aerialPlate } from '../aerial/registry';
import { colors, font } from '@coopr/tokens';

/** Registered High Cedars aerial. One scale, green kept in the open part of the screen. */
export function HoleAerial({ hole, label }: { hole: number; label: string }) {
  const { width, height } = useWindowDimensions();
  const plate = aerialPlate('high-cedars-orting', hole);
  if (!plate) {
    return (
      <View style={styles.miss}>
        <Text style={styles.missText}>Aerial unavailable</Text>
      </View>
    );
  }
  const viewHeight = Math.max(240, height);
  const view = aerialView({
    imageWidth: plate.georef.widthPx,
    imageHeight: plate.georef.heightPx,
    viewWidth: width,
    viewHeight,
    focus: 'green',
    tee: { x: plate.georef.teePx[0], y: plate.georef.teePx[1] },
    green: { x: plate.georef.greenPx[0], y: plate.georef.greenPx[1] },
  });
  const box = {
    position: 'absolute' as const,
    left: view.originX,
    top: view.originY,
    width: plate.georef.widthPx * view.scale,
    height: plate.georef.heightPx * view.scale,
  };
  return (
    <View style={styles.frame} accessibilityLabel={label}>
      <Image source={plate.placeholder} fadeDuration={0} style={box} />
      <Image source={plate.image} fadeDuration={0} style={box} accessibilityLabel="Stylized aerial of this hole. Not current conditions." />
      <View style={styles.credit} pointerEvents="none">
        {aerialPhotoCredit().map((line) => (
          <Text key={line} style={styles.creditText}>{line}</Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: colors.navy, overflow: 'hidden' },
  miss: { flex: 1, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  missText: { color: colors.white, fontFamily: font.family, fontSize: 16, fontWeight: '700' },
  credit: { position: 'absolute', left: 10, right: 10, bottom: 8 },
  creditText: { color: colors.white, fontFamily: font.family, fontSize: 11, fontWeight: '700', textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 4 },
});
