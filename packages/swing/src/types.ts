/** Image plane. +x is the golfer's lead side. +y is down the frame. */
export type JointName =
  | 'nose'
  | 'neck'
  | 'leftShoulder'
  | 'rightShoulder'
  | 'leftHip'
  | 'rightHip'
  | 'leftWrist'
  | 'rightWrist'
  | 'leftAnkle'
  | 'rightAnkle';

export interface Keypoint {
  name: JointName;
  x: number;
  y: number;
  /** 0 to 1. Vision confidence, or a stand-in when the clip was not read on device. */
  confidence: number;
}

export interface PoseFrame {
  timeMs: number;
  joints: Keypoint[];
}

export type SwingPhaseName = 'address' | 'top' | 'impact' | 'finish';

export interface PhaseMark {
  phase: SwingPhaseName;
  timeMs: number;
  frameIndex: number;
}
