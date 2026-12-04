import { FittedCover, auburnRender } from '../auburn-renders';
import { HoleAerial } from '../hole/aerial';
import { resolveHoleImagery, type ImageryView } from './resolve';

/** The hole picture. Overlays stay off unless the resolver says the plate is metric and registered. */
export function HolePicture({ course, hole, kind, label }: { course: 'auburn' | 'high-cedars'; hole: number; kind: ImageryView; label: string }) {
  const asset = resolveHoleImagery(course, hole, kind);
  if (asset.courseId === 'high-cedars') return <HoleAerial hole={asset.hole} label={label} />;
  return <FittedCover source={auburnRender(asset.hole)} label={label} />;
}
