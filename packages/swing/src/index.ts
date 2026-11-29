import { frameStride, fullBodyInFrame, frameRateCheck, trimSwing } from './capture';
import { ageAllowed, caddieLine, rememberSwing, roastLine, type SwingMemory } from './caddie';
import { EARLY_EXTENSION_LIFT, HEAD_DRIFT_BODIES, MIN_FPS, MIN_HAND_TRAVEL_BODIES, MIN_JOINT_CONFIDENCE, MIN_USABLE_FRAMES, PREFERRED_FPS, REVERSE_PIVOT_HIP } from './constants';
import { flawCards, type FlawCard } from './flaws';
import { measureSwing, type SwingMeasure } from './measure';
import { detectPhases } from './phases';
import { analyzeSwing, saveTendencies, type AnalyzeOptions, type SwingReport } from './report';
import { looksNormalized, orientationFromTransform, toBodySpace, type FrameSize, type SwingHand } from './space';
import { NORMALIZED_SIZE, normalizedSwing, syntheticSwing, type SyntheticFlaw } from './synthetic';
import type { JointName, Keypoint, PhaseMark, PoseFrame, SwingPhaseName } from './types';

export { EARLY_EXTENSION_LIFT, HEAD_DRIFT_BODIES, MIN_FPS, MIN_HAND_TRAVEL_BODIES, MIN_JOINT_CONFIDENCE, MIN_USABLE_FRAMES, PREFERRED_FPS, REVERSE_PIVOT_HIP };
export { frameStride, fullBodyInFrame, frameRateCheck, trimSwing };
export { ageAllowed, caddieLine, rememberSwing, roastLine, type SwingMemory };
export { flawCards, type FlawCard };
export { measureSwing, type SwingMeasure };
export { detectPhases };
export { analyzeSwing, saveTendencies, type AnalyzeOptions, type SwingReport };
export { looksNormalized, orientationFromTransform, toBodySpace, type FrameSize, type SwingHand };
export { NORMALIZED_SIZE, normalizedSwing, syntheticSwing, type SyntheticFlaw };
export type { JointName, Keypoint, PhaseMark, PoseFrame, SwingPhaseName };

/**
 * Non-iOS stand-in. The iPhone module reads the clip on device.
 * This returns a labeled synthetic sequence and does not open a video file.
 */
export function stubSwingRead(_uri: string): PoseFrame[] {
  return syntheticSwing('none').map((frame) => ({ ...frame, joints: frame.joints.map((joint) => ({ ...joint })) }));
}
