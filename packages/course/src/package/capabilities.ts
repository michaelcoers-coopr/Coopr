import { hasEligibleMeasuredSample } from '@coopr/engine';
import type { CapabilitySet, CoursePackage, HolePackage, ImageryView } from './types';

export interface HoleCapabilities extends CapabilitySet {
  hole: number;
  reasons: string[];
}

function hasImage(hole: HolePackage, view: ImageryView): boolean {
  return Boolean(hole.images[view]?.sha256);
}

/**
 * Capabilities come from evidence on the package. A declared wish is ignored.
 * Plays-like and personalised clubs stay off here: they also need runtime inputs
 * this package does not contain.
 */
export function deriveHoleCapabilities(hole: HolePackage): HoleCapabilities {
  const reasons: string[] = [];
  const cinematic = hasImage(hole, 'cinematic');
  const tactical = hasImage(hole, 'tactical');
  const elevation = hole.elevationFt != null;
  const gps = Boolean(hole.gps?.validated && hole.gps.provenance && Number.isFinite(hole.gps.lat) && Number.isFinite(hole.gps.lng));
  const hazardIntelligence = hole.hazards.length > 0;
  const strategy = hole.bearingDeg != null && hole.lineYd != null && hole.lineYd > 0 && hazardIntelligence;
  const playsLike = elevation && hole.playsLikeInputs.wind && hole.playsLikeInputs.temperature;
  const personalizedClub = hasEligibleMeasuredSample(hole.playerSampleSize ?? 0);
  if (!playsLike) reasons.push('Plays-like needs elevation plus wind and temperature. Card yardage is not an adjustment.');
  if (!personalizedClub) reasons.push('Personalised club recommendations need an eligible measured sample. Card yardage is not enough.');
  if (tactical && !hole.featuresVerified) reasons.push('Significant features are not separately verified, so geographic overlays stay off.');
  return {
    hole: hole.hole,
    scorecard: hole.par >= 3 && hole.par <= 6,
    cardYardage: Object.keys(hole.yards).length > 0 && Object.values(hole.yards).every((yards) => yards > 0),
    manualDistance: true,
    cinematic,
    tactical,
    gps,
    geographicOverlays: false,
    hazardIntelligence,
    elevation,
    playsLike,
    strategy,
    personalizedClub,
    reasons,
  };
}

export function deriveCourseCapabilities(course: CoursePackage, holes: HoleCapabilities[]): CapabilitySet {
  const every = (key: keyof CapabilitySet) => holes.length === course.holeCount && holes.every((hole) => hole[key]);
  return {
    scorecard: every('scorecard'),
    cardYardage: every('cardYardage'),
    manualDistance: true,
    cinematic: every('cinematic'),
    tactical: every('tactical'),
    gps: every('gps'),
    geographicOverlays: every('geographicOverlays'),
    hazardIntelligence: holes.some((hole) => hole.hazardIntelligence),
    elevation: every('elevation'),
    playsLike: every('playsLike'),
    strategy: every('strategy'),
    personalizedClub: every('personalizedClub'),
  };
}

/** Overlays are applied per hole only after the validator's geographic gate. */
export function withOverlay(cap: HoleCapabilities, overlays: boolean): HoleCapabilities {
  return { ...cap, geographicOverlays: overlays && cap.tactical };
}
