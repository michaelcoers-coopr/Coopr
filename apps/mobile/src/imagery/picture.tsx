import { StyleSheet, Text, View } from 'react-native';
import { colors, font } from '@coopr/tokens';
import { FittedCover } from '../auburn-renders';
import { COURSE_IMAGES } from '../courses/generated/images';
import { HoleAerial } from '../hole/aerial';
import { resolveHoleImagery, type ImageryView } from './resolve';

const NAME: Record<ImageryView, string> = {
  cinematic: "Caddie's Eye",
  tactical: 'Tactical',
};

/**
 * The hole picture for the requested view. A legacy High Cedars aerial keeps
 * its registered framing. Any other plate is the registry file. A missing
 * view is not filled with the other image.
 */
export function HolePicture({ course, hole, kind, label }: { course: string; hole: number; kind: ImageryView | null; label: string }) {
  if (!kind) {
    return (
      <View accessibilityLabel={`${label}. No hole picture is available.`} style={frame.missing}>
        <Text style={frame.note}>No hole picture for this hole.</Text>
      </View>
    );
  }
  const asset = resolveHoleImagery(course, hole, kind);
  if (!asset.available) {
    return (
      <View accessibilityLabel={`${label}. ${NAME[kind]} is not available.`} style={frame.missing}>
        <Text style={frame.note}>{`${NAME[kind]} is not available for this hole.`}</Text>
      </View>
    );
  }
  if (asset.kind === 'tactical' && asset.usesLegacyAerial && (asset.registration === 'validated' || asset.registration === 'framing-only')) {
    return <HoleAerial hole={asset.hole} label={label} />;
  }
  const source = COURSE_IMAGES[`${asset.courseId}:${asset.hole}:${asset.kind}`];
  if (!source) {
    return (
      <View accessibilityLabel={`${label}. ${NAME[kind]} is not available.`} style={frame.missing}>
        <Text style={frame.note}>{`${NAME[kind]} is not available for this hole.`}</Text>
      </View>
    );
  }
  return <FittedCover source={source} label={label} />;
}

const frame = StyleSheet.create({
  missing: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.navy },
  note: { color: colors.white, fontFamily: font.family, fontSize: 16, textAlign: 'center', paddingHorizontal: 24 },
});
