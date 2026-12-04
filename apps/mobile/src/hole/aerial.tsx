import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { AERIAL_MARKER_SKIPPED, aerialPhotoCredit, aerialScreenPoint, aerialView, verifiedAerialMarkers } from '../aerial/project';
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
  const markers = verifiedAerialMarkers(plate.georef);
  const tee = markers ? aerialScreenPoint(view, markers.tee) : null;
  const green = markers ? aerialScreenPoint(view, markers.green) : null;
  return (
    <View style={styles.frame} accessibilityLabel={label}>
      <Image source={plate.placeholder} fadeDuration={0} style={box} />
      <Image source={plate.image} fadeDuration={0} style={box} accessibilityLabel="Stylized aerial of this hole. Not current conditions." />
      {tee ? <View pointerEvents="none" accessibilityLabel="Tee" style={[styles.marker, { left: tee.x - 8, top: tee.y - 8 }]} /> : null}
      {green ? <View pointerEvents="none" accessibilityLabel="Green" style={[styles.marker, styles.green, { left: green.x - 8, top: green.y - 8 }]} /> : null}
      <View style={styles.credit} pointerEvents="none">
        {aerialPhotoCredit().map((line) => (
          <Text key={line} style={styles.creditText}>{line}</Text>
        ))}
        {markers ? null : <Text style={styles.creditText}>{AERIAL_MARKER_SKIPPED}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: colors.navy, overflow: 'hidden' },
  miss: { flex: 1, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  missText: { color: colors.white, fontFamily: font.family, fontSize: 16, fontWeight: '700' },
  credit: { position: 'absolute', left: 74, right: 10, bottom: '42%', backgroundColor: 'rgba(11,31,58,0.92)', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 6, zIndex: 4 },
  creditText: { color: colors.white, fontFamily: font.family, fontSize: 11, lineHeight: 14, fontWeight: '700' },
  marker: { position: 'absolute', width: 16, height: 16, borderRadius: 8, backgroundColor: colors.white, borderWidth: 2, borderColor: colors.navy },
  green: { backgroundColor: '#8AC926' },
});
