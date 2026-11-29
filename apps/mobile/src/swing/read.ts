import { syntheticSwing, type FrameSize, type PoseFrame } from '@coopr/swing';

export type ClipSource = 'vision' | 'unavailable' | 'sample';

export interface ClipRead {
  source: ClipSource;
  frames: PoseFrame[];
  size: FrameSize | null;
  note: string;
}

const JOINTS = new Set(['nose', 'neck', 'leftShoulder', 'rightShoulder', 'leftHip', 'rightHip', 'leftWrist', 'rightWrist', 'leftAnkle', 'rightAnkle']);

interface NativePayload {
  timeMs?: number;
  width?: number;
  height?: number;
  joints?: { name?: string; x?: number; y?: number; confidence?: number }[];
}

/** A native read. Empty means this build did not decode the clip. The sample is never substituted. */
export function recordedRead(payload: readonly NativePayload[] | null): ClipRead {
  const frames: PoseFrame[] = [];
  let size: FrameSize | null = null;
  for (const frame of payload ?? []) {
    if (size == null && frame.width && frame.height && frame.width > 0 && frame.height > 0) {
      size = { width: frame.width, height: frame.height };
    }
    const joints = (frame.joints ?? []).flatMap((point) => {
      if (!point.name || !JOINTS.has(point.name)) return [];
      if (typeof point.x !== 'number' || typeof point.y !== 'number' || typeof point.confidence !== 'number') return [];
      return [{ name: point.name as PoseFrame['joints'][number]['name'], x: point.x, y: point.y, confidence: point.confidence }];
    });
    if (typeof frame.timeMs === 'number' && joints.length > 0) frames.push({ timeMs: frame.timeMs, joints });
  }
  if (frames.length === 0) {
    return {
      source: 'unavailable',
      frames: [],
      size: null,
      note: 'This build has no Apple Vision reader. The clip stayed on this phone and was not decoded.',
    };
  }
  return {
    source: 'vision',
    frames,
    size,
    note: 'Read on this phone. Estimated. The clip stayed here and was not saved.',
  };
}

/** Labeled sample with one provisional card. Not a recording. */
export function sampleRead(): ClipRead {
  return {
    source: 'sample',
    frames: syntheticSwing('head-drift'),
    size: null,
    note: 'Labeled sample, not your clip. The card below is from that sample.',
  };
}

export async function readRecordedClip(uri: string): Promise<ClipRead> {
  if (!uri) return recordedRead(null);
  try {
    const native = await import('../../modules/coopr-swing-vision/src/index');
    const reader = native.nativeReader();
    if (!reader) return recordedRead(null);
    const frames = await reader.readClip(uri);
    return recordedRead(frames);
  } catch {
    return recordedRead(null);
  }
}
