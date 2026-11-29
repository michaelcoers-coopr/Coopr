import { stubSwingRead, type PoseFrame } from '@coopr/swing';

export interface ClipRead {
  source: 'stub';
  frames: PoseFrame[];
  note: string;
}

/**
 * The iPhone module is apps/mobile/modules/coopr-swing-vision.
 * It is not linked into this JavaScript runtime, so a clip is not decoded here.
 */
export async function readRecordedClip(uri: string): Promise<ClipRead> {
  return {
    source: 'stub',
    frames: stubSwingRead(uri),
    note: 'Apple Vision is not in this build. These frames are a labeled sample. The clip stayed on this phone and was not read.',
  };
}
