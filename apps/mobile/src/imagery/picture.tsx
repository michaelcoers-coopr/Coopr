import { StyleSheet, View } from 'react-native';
import { FittedCover } from '../auburn-renders';
import { COURSE_IMAGES } from '../courses/generated/images';
import { HoleAerial } from '../hole/aerial';
import { resolveHoleImagery, type ImageryView } from './resolve';

/**
 * The hole picture. A tactical plate with a stored matrix keeps the existing
 * aerial framing, including a framing-only plate whose alignment is not validated.
 * Overlays stay off unless the resolver says so. The other view is never substituted.
 */
export function HolePicture({ course, hole, kind, label }: { course: 'auburn' | 'high-cedars'; hole: number; kind: ImageryView; label: string }) {
  const asset = resolveHoleImagery(course, hole, kind);
  if (!asset.available) {
    return <View accessibilityLabel={`${label}. ${kind} view is not available.`} style={frame.missing} />;
  }
  if (asset.kind === 'tactical' && (asset.registration === 'validated' || asset.registration === 'framing-only')) {
    return <HoleAerial hole={asset.hole} label={label} />;
  }
  const source = COURSE_IMAGES[`${asset.courseId}:${asset.hole}:${asset.kind}`];
  if (!source) return <View accessibilityLabel={`${label}. ${kind} view is not available.`} style={frame.missing} />;
  return <FittedCover source={source} label={label} />;
}

const frame = StyleSheet.create({
  missing: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
});
