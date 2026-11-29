/**
 * Provisional gates and flaw cuts.
 * These are named so a later pass can change them.
 * They are not published norms and not a measurement of a tour swing.
 */

/** A joint under this confidence is left out of that measurement. */
export const MIN_JOINT_CONFIDENCE = 0.5;

/** Fewer usable frames than this and the read is refused. */
export const MIN_USABLE_FRAMES = 8;

/** Head moves more than this many body-heights toward or away from the lead side by impact. */
export const HEAD_DRIFT_BODIES = 0.15;

/** Hips rise more than this many body-heights between address and impact. */
export const EARLY_EXTENSION_LIFT = 0.12;

/** Hips shift toward the lead side in the backswing by more than this many body-heights. */
export const REVERSE_PIVOT_HIP = 0.1;

/** Hands must rise at least this many body-heights or the clip is not treated as a swing. */
export const MIN_HAND_TRAVEL_BODIES = 1.5;

/** Preferred capture rates. 60 is usable. Under 30 is refused. */
export const PREFERRED_FPS = [120, 240] as const;
export const MIN_FPS = 30;
