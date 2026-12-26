import { angleDelta, headingDeg, metersPerPixel, projectAffinePx } from './affine';
import { sha256 } from './hash';
import { deriveCourseCapabilities, deriveHoleCapabilities, withOverlay, type HoleCapabilities } from './capabilities';
import {
  AFFINE_TOLERANCE_PX,
  COURSE_BYTES_ERROR,
  COURSE_BYTES_WARN,
  COURSE_SCHEMA,
  GEO_HEADING_DEG,
  GEO_HOLD_OUT_MIN,
  GEO_RESIDUAL_M,
  VISUAL_APPROVAL_MIN,
  type CapabilitySet,
  type CoursePackage,
  type GeorefRecord,
  type HolePackage,
  type ValidationIssue,
} from './types';

export interface ValidationReport {
  id: string;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  bytes: number;
  course: CapabilitySet;
  holes: HoleCapabilities[];
}

function issue(id: string, severity: 'error' | 'warn', scope: string, message: string): ValidationIssue {
  return { id, severity, scope, message };
}

function isPermutation(values: number[], count: number): boolean {
  if (values.length !== count) return false;
  const set = new Set(values);
  if (set.size !== count) return false;
  for (let n = 1; n <= count; n += 1) if (!set.has(n)) return false;
  return true;
}

function overlaysFor(hole: CoursePackage['holes'][number], issues: ValidationIssue[]): boolean {
  const image = hole.images.tactical;
  const geo = hole.georef;
  const scope = `hole ${hole.hole}`;
  if (!image || !geo) return false;
  if (image.view !== 'tactical') return false;
  const matrix = geo.matrix;
  const determinant = matrix.m00 * matrix.m11 - matrix.m01 * matrix.m10;
  if (![geo.widthPx, geo.heightPx, geo.center.lat, geo.center.lng, ...Object.values(matrix), determinant].every(Number.isFinite) ||
      geo.widthPx <= 0 || geo.heightPx <= 0 || determinant === 0) {
    issues.push(issue('A02', 'error', scope, 'Georef needs finite dimensions/coordinates and an invertible affine transform. Overlays are off.'));
    return false;
  }
  if (geo.bindsToImageSha256 !== image.sha256) {
    issues.push(issue('A01', 'error', scope, 'Georef is bound to a different sha256 than the delivered tactical file. Overlays are off.'));
    return false;
  }
  if (geo.visualApprovalSha256 && geo.visualApprovalSha256 !== image.sha256) {
    issues.push(issue('A-visual', 'error', scope, 'Visual approval is bound to a different sha256. It does not cover this file.'));
    return false;
  }
  if (geo.geographicApprovalSha256 && geo.geographicApprovalSha256 !== image.sha256) {
    issues.push(issue('A-geo', 'error', scope, 'Geographic approval is bound to a different sha256. It does not cover this file.'));
    return false;
  }
  let affineOk = true;
  for (const point of geo.controlPoints) {
    const hit = projectAffinePx(geo, point.lat, point.lng);
    const dx = hit.x - point.expectedPx[0];
    const dy = hit.y - point.expectedPx[1];
    const px = Math.hypot(dx, dy);
    if (!Number.isFinite(px) || px > AFFINE_TOLERANCE_PX) {
      affineOk = false;
      issues.push(issue('A02', 'error', scope, `Control point ${point.name} residual ${px.toFixed(2)} px exceeds ${AFFINE_TOLERANCE_PX} px.`));
    }
  }
  const locationKey = (point: typeof geo.controlPoints[number]) => `${point.lat},${point.lng}`;
  const pixelKey = (point: typeof geo.controlPoints[number]) => point.expectedPx.join(',');
  const fit = geo.controlPoints.filter((point) => point.usedInFit);
  const locations = new Set(fit.map(locationKey));
  const pixels = new Set(fit.map(pixelKey));
  const holdOut = geo.controlPoints.filter((point) => {
    if (!point.independent || point.usedInFit || ![point.lat, point.lng, ...point.expectedPx].every(Number.isFinite)) return false;
    const location = locationKey(point);
    const pixel = pixelKey(point);
    if (locations.has(location) || pixels.has(pixel)) return false;
    locations.add(location);
    pixels.add(pixel);
    return true;
  });
  if (holdOut.length < GEO_HOLD_OUT_MIN) {
    issues.push(issue('A03', 'warn', scope, `${holdOut.length} distinct independent hold-out points. Overlays need ${GEO_HOLD_OUT_MIN} distinct geographic and pixel locations, excluding fit locations and points taken from the image.`));
    return false;
  }
  const meters = metersPerPixel(geo.matrix);
  for (const point of holdOut) {
    const hit = projectAffinePx(geo, point.lat, point.lng);
    const residualM = Math.hypot(hit.x - point.expectedPx[0], hit.y - point.expectedPx[1]) * meters;
    if (!Number.isFinite(residualM) || residualM > GEO_RESIDUAL_M) {
      issues.push(issue('A03', 'error', scope, `Hold-out ${point.name} residual ${residualM.toFixed(2)} m exceeds ${GEO_RESIDUAL_M} m.`));
      return false;
    }
  }
  const tee = geo.controlPoints.find((point) => point.name === 'tee');
  const green = geo.controlPoints.find((point) => point.name === 'green_center');
  if (tee && green && hole.bearingDeg != null) {
    const heading = headingDeg(tee.lat, tee.lng, green.lat, green.lng);
    const delta = angleDelta(heading, hole.bearingDeg);
    if (delta > GEO_HEADING_DEG) {
      issues.push(issue('A04', 'error', scope, `Tee-to-green heading differs from the hole bearing by ${delta.toFixed(1)}°. Limit is ${GEO_HEADING_DEG}°.`));
      return false;
    }
  }
  if (!hole.featuresVerified || !geo.humanAlignment) {
    issues.push(issue('A-features', 'warn', scope, 'Tees, greens, bunkers, water, and fairways are not separately verified, and no human alignment review is recorded. Overlays stay off.'));
    return false;
  }
  if (!affineOk) return false;
  if (!geo.geographicApprovalSha256 || geo.geographicApprovalSha256 !== image.sha256) {
    issues.push(issue('A-geo', 'warn', scope, 'No geographic approval is bound to this exact file. Overlays stay off.'));
    return false;
  }
  if (!spatiallyDistributed(holdOut)) {
    issues.push(issue('A03', 'warn', scope, 'Hold-out points are not spatially distributed. Overlays stay off.'));
    return false;
  }
  return true;
}

function spatiallyDistributed(points: readonly { lat: number; lng: number }[]): boolean {
  let max = 0;
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      const a = points[i]!;
      const b = points[j]!;
      const mean = ((a.lat + b.lat) / 2) * Math.PI / 180;
      const north = ((b.lat - a.lat) * Math.PI / 180) * 6_371_000;
      const east = ((b.lng - a.lng) * Math.PI / 180) * 6_371_000 * Math.cos(mean);
      max = Math.max(max, Math.hypot(north, east));
    }
  }
  return max >= 50;
}

export type PlateRegistration = 'validated' | 'framing-only' | 'unvalidated' | 'none';

function affineSelfCheck(geo: GeorefRecord): boolean {
  return geo.controlPoints.every((point) => {
    const hit = projectAffinePx(geo, point.lat, point.lng);
    return Math.hypot(hit.x - point.expectedPx[0], hit.y - point.expectedPx[1]) <= AFFINE_TOLERANCE_PX;
  });
}

/** Validated only when the geographic gate passed. A stored matrix that has not passed is framing-only. */
export function plateRegistration(hole: HolePackage, overlays: boolean): PlateRegistration {
  const image = hole.images.tactical;
  const geo = hole.georef;
  if (!image || !geo) return 'none';
  if (geo.bindsToImageSha256 !== image.sha256 || !affineSelfCheck(geo)) return 'unvalidated';
  return overlays ? 'validated' : 'framing-only';
}

/** Compare recorded delivery files with bytes on disk. A mismatch voids approvals bound to that sha256. */
export function checkDeliveredFiles(course: CoursePackage, read: (file: string) => Buffer | null): { issues: ValidationIssue[]; course: CoursePackage } {
  const next = JSON.parse(JSON.stringify(course)) as CoursePackage;
  const issues: ValidationIssue[] = [];
  for (const hole of next.holes) {
    for (const image of Object.values(hole.images)) {
      if (!image) continue;
      const where = `${next.id} hole ${hole.hole} ${image.view}`;
      const buf = read(image.file);
      if (!buf) {
        issues.push(issue('V06', 'error', where, `Delivery file ${image.file} is missing. Approvals bound to ${image.sha256} are void.`));
        voidApprovals(next, hole, image.sha256);
        continue;
      }
      const hash = sha256(buf);
      if (hash !== image.sha256 || buf.length !== image.bytes) {
        issues.push(issue('V06', 'error', where, `On-disk sha256 ${hash} (${buf.length} bytes) does not match recorded ${image.sha256} (${image.bytes} bytes). Approvals bound to the recorded file are void.`));
        voidApprovals(next, hole, image.sha256);
      }
    }
  }
  return { issues, course: next };
}

function voidApprovals(course: CoursePackage, hole: HolePackage, recordedSha: string) {
  course.plateApprovals = (course.plateApprovals ?? []).filter((item) => !(item.hole === hole.hole && item.sha256 === recordedSha));
  if (hole.georef?.visualApprovalSha256 === recordedSha) hole.georef.visualApprovalSha256 = null;
  if (hole.georef?.geographicApprovalSha256 === recordedSha) hole.georef.geographicApprovalSha256 = null;
  if (course.approval.visual?.assetSha256 === recordedSha) course.approval.visual = { ...course.approval.visual, assetSha256: null };
  if (course.approval.geographic?.assetSha256 === recordedSha) course.approval.geographic = { ...course.approval.geographic, assetSha256: null };
}

export function validateCourse(course: CoursePackage): ValidationReport {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const push = (item: ValidationIssue) => (item.severity === 'error' ? errors : warnings).push(item);
  if (course.schema !== COURSE_SCHEMA) push(issue('V01', 'error', course.id, `Schema ${course.schema} is not ${COURSE_SCHEMA}.`));
  if (course.synthetic && course.public) push(issue('V-public', 'error', course.id, 'A synthetic course cannot be public.'));
  if (course.status === 'draft' && course.public) push(issue('V-public', 'error', course.id, 'A draft course cannot be public.'));
  const numbers = course.holes.map((hole) => hole.hole).sort((a, b) => a - b);
  const contiguous = numbers.length === course.holeCount && numbers.every((n, index) => n === index + 1);
  if (!contiguous) push(issue('V02', 'error', course.id, 'Hole numbers must be contiguous and match holeCount.'));
  const parSum = course.holes.reduce((sum, hole) => sum + hole.par, 0);
  if (parSum !== course.par) push(issue('V03', 'error', course.id, `Hole pars sum to ${parSum}, not course par ${course.par}.`));
  const waived = new Set(course.discrepancies.map((item) => item.tee).filter((tee): tee is string => Boolean(tee)));
  for (const tee of course.tees) {
    const sum = course.holes.reduce((total, hole) => total + (hole.yards[tee.key] ?? 0), 0);
    if (sum !== tee.totalYards) {
      const severity = waived.has(tee.key) ? 'warn' : 'error';
      push(issue('V03', severity, `${course.id} ${tee.key}`, `Hole yards sum to ${sum}. The recorded total is ${tee.totalYards}. Source digits are left unchanged.`));
    }
    for (const hole of course.holes) {
      if (hole.yards[tee.key] == null) push(issue('V04', 'error', `hole ${hole.hole}`, `Missing ${tee.key} yardage.`));
    }
  }
  for (const row of [course.holes.map((hole) => hole.strokeIndex.default)]) {
    if (!isPermutation(row, course.holeCount)) push(issue('V03', 'error', course.id, 'Default stroke indexes are not a permutation of 1..N.'));
  }
  const teeKeys = new Set<string>();
  for (const hole of course.holes) {
    for (const [tee, value] of Object.entries(hole.strokeIndex.byTee ?? {})) teeKeys.add(tee);
    if (hole.par < 3 || hole.par > 6) push(issue('V03', 'error', `hole ${hole.hole}`, `Par ${hole.par} is outside 3–6.`));
  }
  for (const tee of teeKeys) {
    const values = course.holes.map((hole) => hole.strokeIndex.byTee?.[tee]).filter((value): value is number => value != null);
    if (values.length === course.holeCount && !isPermutation(values, course.holeCount)) {
      push(issue('V03', 'error', tee, 'Stroke indexes for this tee are not a permutation of 1..N.'));
    }
  }
  if (Math.abs(course.location.lat) > 90 || Math.abs(course.location.lng) > 180) {
    push(issue('V05', 'error', course.id, 'Course location is outside the valid lat/lng range.'));
  }
  const seen = new Map<string, string>();
  let bytes = 0;
  for (const hole of course.holes) {
    if (hole.gps && (!hole.gps.validated || !hole.gps.provenance)) {
      push(issue('C-gps', 'warn', `hole ${hole.hole}`, 'A coordinate without provenance and validation is not a verified GPS target.'));
    }
    for (const image of Object.values(hole.images)) {
      if (!image) continue;
      bytes += image.bytes;
      if (image.view === 'cinematic' && image.disclosure == null) {
        push(issue('A07', 'warn', `hole ${hole.hole}`, 'Cinematic imagery is illustrative and is never a measurement surface.'));
      }
      const prior = seen.get(image.sha256);
      const where = `${course.id} hole ${hole.hole} ${image.view}`;
      if (prior && prior !== where && image.sharedPlaceholder !== true) push(issue('V07', 'error', where, `sha256 is already used by ${prior}.`));
      else seen.set(image.sha256, where);
      if (image.view === 'cinematic' && hole.georef?.bindsToImageSha256 === image.sha256) {
        push(issue('A07', 'error', where, 'A cinematic plate cannot be the measurement image.'));
      }
      for (const ref of new Set([...image.provenanceRef, ...(image.ai?.derivedFrom ?? [])])) {
        const source = course.provenance.find((item) => item.id === ref);
        if (!source) push(issue('V08', 'error', where, `provenanceRef ${ref} is missing.`));
        else if (source.rightsState === 'quarantined') {
          push(issue('L-quarantine', 'error', where, `${source.id} is quarantined and cannot be shipped or used for generation.`));
        }
      }
    }
  }
  const overlayIssues: ValidationIssue[] = [];
  const holes = course.holes.map((hole) => withOverlay(deriveHoleCapabilities(hole), overlaysFor(hole, overlayIssues)));
  for (const item of overlayIssues) push(item);
  if (bytes > COURSE_BYTES_ERROR) push(issue('D-size', 'error', course.id, `Delivered assets are ${bytes} bytes, over the 30 MB limit.`));
  else if (bytes > COURSE_BYTES_WARN) push(issue('D-size', 'warn', course.id, `Delivered assets are ${bytes} bytes, over the 20 MB warning.`));
  for (const source of course.provenance) {
    if (source.rightsState === 'quarantined') {
      push(issue('L-quarantine', 'warn', source.id, source.quarantineReason ?? 'Quarantined. Not for generation or distribution.'));
    }
    if (!source.storage?.uri) push(issue('V08', 'error', source.id, 'A storage URI is required, even when the location is still provisional.'));
  }
  if (course.approval.visual?.score != null && course.approval.visual.score < VISUAL_APPROVAL_MIN) {
    push(issue('V-visual', 'error', course.id, `Visual score ${course.approval.visual.score} is below ${VISUAL_APPROVAL_MIN}.`));
  }
  for (const hole of course.holes) {
    for (const image of Object.values(hole.images)) {
      if (!image?.aiGenerated) continue;
      const approved = (course.plateApprovals ?? []).some((item) => item.gate === 'visual' && item.hole === hole.hole && item.view === image.view && item.sha256 === image.sha256 && (item.score ?? 0) >= 90);
      if (!approved) push(issue('V-unapproved', 'warn', `${course.id} hole ${hole.hole} ${image.view}`, `Imported plate ${image.sha256.slice(0, 12)} is not visually approved. Players are not offered it.`));
    }
  }
  if (course.approval.legal?.commercialUse !== 'approved') {
    push(issue('L-commercial', 'warn', course.id, 'Commercial use is not approved. Release stays subject to source rights.'));
  }
  return { id: course.id, errors, warnings, bytes, holes, course: deriveCourseCapabilities(course, holes) };
}

/** Same sha256 on two holes is an accidental reuse unless both records are an approved shared placeholder. */
export function validateLibrary(courses: readonly CoursePackage[]): ValidationIssue[] {
  const seen = new Map<string, string>();
  const issues: ValidationIssue[] = [];
  for (const course of courses) {
    for (const hole of course.holes) {
      for (const image of Object.values(hole.images)) {
        if (!image) continue;
        const where = `${course.id} hole ${hole.hole} ${image.view}`;
        const prior = seen.get(image.sha256);
        if (prior && prior !== where) {
          const shared = image.sharedPlaceholder === true;
          issues.push(issue(shared ? 'V07' : 'V07', shared ? 'warn' : 'error', where, shared
            ? `Shared placeholder also used by ${prior}.`
            : `sha256 is already used by ${prior}. Cross-course reuse is not an approved placeholder.`));
        } else seen.set(image.sha256, where);
      }
    }
  }
  return issues;
}
