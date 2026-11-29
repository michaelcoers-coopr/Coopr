import { requireNativeModule } from 'expo-modules-core';

export interface NativeJoint {
  name: string;
  x: number;
  y: number;
  confidence: number;
  z?: number;
}

export interface NativeFrame {
  timeMs: number;
  width?: number;
  height?: number;
  orientation?: string;
  joints: NativeJoint[];
  joints3d?: NativeJoint[];
}

type NativeReader = {
  readClip(uri: string): Promise<NativeFrame[]>;
};

/** Present only after this module is linked into an iOS build. */
export function nativeReader(): NativeReader | null {
  try {
    return requireNativeModule<NativeReader>('CooprSwingVision');
  } catch {
    return null;
  }
}
