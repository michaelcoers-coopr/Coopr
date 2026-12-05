import type { CoursePackage, HolePackage, ImageRecord, ImageryView, SourceRights, ValidationIssue } from './types';

const VIEWS: ImageryView[] = ['cinematic', 'tactical'];

function issue(scope: string, message: string): ValidationIssue {
  return { id: 'V06', severity: 'error', scope, message };
}

function isImport(image: ImageRecord): boolean {
  return image.aiGenerated === true || image.ai != null;
}

export function plateVisuallyApproved(course: CoursePackage, hole: number, view: ImageryView, sha256: string): boolean {
  return (course.plateApprovals ?? []).some((item) => item.gate === 'visual' && item.hole === hole && item.view === view && item.sha256 === sha256 && (item.score ?? 0) >= 90);
}

/** Players see a shipped or approved plate. Pending, rejected, and unapproved imports are left out of the bundle. */
export function playerCourse(stored: CoursePackage, assembled: CoursePackage | null): CoursePackage {
  const next = JSON.parse(JSON.stringify(stored)) as CoursePackage;
  for (const hole of next.holes) {
    const shipped = assembled?.holes.find((item) => item.hole === hole.hole);
    for (const view of VIEWS) {
      const image = hole.images[view];
      if (!image || plateVisuallyApproved(stored, hole.hole, view, image.sha256)) continue;
      const fallback = shipped?.images[view];
      if (fallback && plateVisuallyApproved(stored, hole.hole, view, fallback.sha256)) hole.images[view] = fallback;
      else delete hole.images[view];
    }
  }
  next.candidates = [];
  return next;
}

function carryProvenance(course: CoursePackage, previous: CoursePackage, image: ImageRecord) {
  for (const ref of image.provenanceRef) {
    if (course.provenance.some((item) => item.id === ref)) continue;
    const source = previous.provenance.find((item) => item.id === ref);
    if (source) course.provenance.push(JSON.parse(JSON.stringify(source)) as SourceRights);
  }
}

/** Drop every approval on a changed plate. A rebound georef no longer matches the old sha, so the clear cannot depend on that match. */
function voidBound(hole: HolePackage, sha: string, view: ImageryView) {
  const geo = hole.georef;
  if (!geo) return;
  if (view !== 'tactical') {
    if (geo.visualApprovalSha256 === sha) geo.visualApprovalSha256 = null;
    if (geo.geographicApprovalSha256 === sha) geo.geographicApprovalSha256 = null;
    return;
  }
  geo.visualApprovalSha256 = null;
  geo.geographicApprovalSha256 = null;
  geo.humanAlignment = false;
  const plate = hole.images.tactical;
  if (plate?.alignmentReview) plate.alignmentReview = { ...plate.alignmentReview, result: 'pending', by: null };
}

/**
 * Copy approval and registration stamps from the last published package when the
 * image sha256 is unchanged. A changed delivery file voids only the stamps bound
 * to the old sha and is a publication error.
 */
export function reconcileDelivery(previous: CoursePackage | null, assembled: CoursePackage): { course: CoursePackage; issues: ValidationIssue[] } {
  if (!previous) return { course: assembled, issues: [] };
  const course = JSON.parse(JSON.stringify(assembled)) as CoursePackage;
  // Retain source history even after its candidate is consumed or replaced.
  // Appending it before active/candidate reconciliation also keeps rebuild order stable.
  for (const source of previous.provenance) {
    if (!course.provenance.some((item) => item.id === source.id)) {
      course.provenance.push(JSON.parse(JSON.stringify(source)) as SourceRights);
    }
  }
  const issues: ValidationIssue[] = [];
  const changed = new Set<string>();
  for (const hole of course.holes) {
    const prior = previous.holes.find((item) => item.hole === hole.hole);
    if (!prior) continue;
    for (const view of VIEWS) {
      const next = hole.images[view];
      const prev = prior.images[view];
      if (prev && isImport(prev) && (!next || prev.sha256 !== next.sha256)) {
        hole.images[view] = JSON.parse(JSON.stringify(prev)) as ImageRecord;
        carryProvenance(course, previous, prev);
        if (view === 'tactical') {
          const registered = prior.georef?.bindsToImageSha256 === prev.sha256;
          hole.georef = registered ? JSON.parse(JSON.stringify(prior.georef)) : null;
          hole.featuresVerified = registered && prior.featuresVerified;
        }
        continue;
      }
      if (prev && (!next || prev.sha256 !== next.sha256)) {
        changed.add(prev.sha256);
        issues.push(issue(
          `${course.id} hole ${hole.hole} ${view}`,
          `Delivery sha256 changed from ${prev.sha256} to ${next?.sha256 ?? 'missing'}. Approvals bound to the old file are void. Publication waits for a new approval.`,
        ));
        voidBound(hole, prev.sha256, view);
        if (view === 'tactical') hole.featuresVerified = false;
        continue;
      }
      if (!prev || !next) continue;
      if (prev.ai) next.ai = prev.ai;
      if (prev.alignmentReview) next.alignmentReview = prev.alignmentReview;
      if (prev.derivedFromSha256) next.derivedFromSha256 = prev.derivedFromSha256;
      if (prev.recipe) next.recipe = prev.recipe;
      if (view === 'tactical' && prior.georef && hole.georef && prior.georef.bindsToImageSha256 === prev.sha256) {
        hole.georef.visualApprovalSha256 = prior.georef.visualApprovalSha256;
        hole.georef.geographicApprovalSha256 = prior.georef.geographicApprovalSha256;
        hole.georef.humanAlignment = prior.georef.humanAlignment;
        hole.featuresVerified = prior.featuresVerified;
        for (const point of hole.georef.controlPoints) {
          const old = prior.georef.controlPoints.find((item) => item.name === point.name && item.lat === point.lat && item.lng === point.lng);
          if (!old) continue;
          point.independent = old.independent;
          point.usedInFit = old.usedInFit;
        }
      }
    }
  }
  if (previous.approval.visual) {
    const sha = previous.approval.visual.assetSha256;
    course.approval.visual = sha && changed.has(sha) ? { ...previous.approval.visual, assetSha256: null, score: null } : previous.approval.visual;
  }
  if (previous.approval.geographic) {
    const sha = previous.approval.geographic.assetSha256;
    course.approval.geographic = sha && changed.has(sha)
      ? { ...previous.approval.geographic, assetSha256: null }
      : previous.approval.geographic;
  }
  if (previous.approval.legal) course.approval.legal = previous.approval.legal;
  course.candidates = JSON.parse(JSON.stringify(previous.candidates ?? [])) as CoursePackage['candidates'];
  for (const candidate of course.candidates) carryProvenance(course, previous, candidate.image);
  const kept = (previous.plateApprovals ?? []).filter((item) => !changed.has(item.sha256));
  const added = (assembled.plateApprovals ?? []).filter((item) => {
    // Existing packages own their approval ledger, including explicit revocations.
    if (previous.plateApprovals != null) return false;
    if (changed.has(item.sha256) || kept.some((prior) => prior.hole === item.hole && prior.view === item.view && prior.gate === item.gate && prior.sha256 === item.sha256)) return false;
    const shipped = assembled.holes.find((hole) => hole.hole === item.hole)?.images[item.view];
    return shipped?.sha256 === item.sha256;
  });
  course.plateApprovals = [...kept, ...added];
  return { course, issues };
}
