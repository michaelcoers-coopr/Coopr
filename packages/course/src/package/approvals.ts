import type { CoursePackage, ImageryView, ImageRecord, PlateApproval, PlateCandidate } from './types';
import { plateVisuallyApproved } from './persist';

export type ApprovalGate = 'visual' | 'geographic';

function plateImage(course: CoursePackage, hole: number, view: ImageryView, sha256?: string): ImageRecord | null {
  const row = course.holes.find((item) => item.hole === hole);
  const active = row?.images[view];
  if (sha256) {
    if (active?.sha256 === sha256) return active;
    return (course.candidates ?? []).find((item) => item.hole === hole && item.view === view && item.sha256 === sha256)?.image ?? null;
  }
  const pending = (course.candidates ?? []).filter((item) => item.hole === hole && item.view === view && item.state === 'pending');
  return pending.at(-1)?.image ?? active ?? null;
}

export function matchingShas(course: CoursePackage, hole: number, view: ImageryView, prefix: string): string[] {
  const shas = new Set<string>();
  const active = course.holes.find((item) => item.hole === hole)?.images[view];
  if (active?.sha256.startsWith(prefix)) shas.add(active.sha256);
  for (const candidate of course.candidates ?? []) {
    if (candidate.hole === hole && candidate.view === view && candidate.sha256.startsWith(prefix)) shas.add(candidate.sha256);
  }
  // Filenames identify original bytes; approvals always bind to delivered bytes.
  const images = [active, ...(course.candidates ?? []).filter((item) => item.hole === hole && item.view === view).map((item) => item.image)];
  for (const image of images) {
    if (image?.derivedFromSha256?.startsWith(prefix)) shas.add(image.sha256);
  }
  for (const approval of course.plateApprovals ?? []) {
    if (approval.hole === hole && approval.view === view && approval.sha256.startsWith(prefix)) shas.add(approval.sha256);
  }
  return [...shas];
}

/** A full sha256 is the stable id. A prefix is accepted only when it matches one plate. */
export function resolvePlateSha(course: CoursePackage, hole: number, view: ImageryView, prefix: string): string {
  const matches = matchingShas(course, hole, view, prefix);
  if (matches.length === 1) return matches[0]!;
  if (matches.length === 0) throw new Error(`no plate matches ${prefix}. The id is the full 64-character sha256.`);
  throw new Error(`prefix ${prefix} matches ${matches.length} plates. Pass more of the 64-character sha256.`);
}

/** Record one gate for one sha. Other approved shas stay in the package. */
export function recordPlateApproval(course: CoursePackage, input: {
  hole: number;
  view: ImageryView;
  gate: ApprovalGate;
  by: string;
  note: string;
  date: string;
  score?: number;
  sha256?: string;
}): CoursePackage {
  const next = JSON.parse(JSON.stringify(course)) as CoursePackage;
  if (!input.by.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !Number.isFinite(Date.parse(input.date)) || new Date(input.date).toISOString().slice(0, 10) !== input.date) throw new Error('Approval requires a reviewer and valid ISO date.');
  if (input.score != null && (!Number.isFinite(input.score) || input.score < 0 || input.score > 100)) throw new Error('Approval score must be between 0 and 100.');
  const sha = input.sha256 ? resolvePlateSha(next, input.hole, input.view, input.sha256) : undefined;
  const rejected = sha ? (next.candidates ?? []).find((item) => item.hole === input.hole && item.view === input.view && item.sha256 === sha && item.state === 'rejected') : undefined;
  if (rejected) throw new Error(`sha ${rejected.sha256} is rejected. Import a new file. The live plate is unchanged.`);
  const image = plateImage(next, input.hole, input.view, sha);
  if (!image) throw new Error(`no ${input.view} plate on hole ${input.hole}`);
  const approval: PlateApproval = {
    hole: input.hole,
    view: input.view,
    sha256: image.sha256,
    gate: input.gate,
    score: input.gate === 'visual' ? input.score ?? 90 : input.score ?? null,
    by: input.by,
    date: input.date,
    note: input.note,
    baseline: false,
  };
  const rest = (next.plateApprovals ?? []).filter((item) => !(item.hole === approval.hole && item.view === approval.view && item.gate === approval.gate && item.sha256 === approval.sha256));
  next.plateApprovals = [...rest, approval];
  return next;
}

/** Mark a candidate rejected. The live plate is not replaced. */
export function rejectPlateCandidate(course: CoursePackage, input: { hole: number; view: ImageryView; sha256?: string }): CoursePackage {
  const next = JSON.parse(JSON.stringify(course)) as CoursePackage;
  const candidates = next.candidates ?? [];
  const sha = input.sha256 ? resolvePlateSha(next, input.hole, input.view, input.sha256) : undefined;
  const match = [...candidates].reverse().find((item) => item.hole === input.hole && item.view === input.view && item.state === 'pending' && (!sha || item.sha256 === sha));
  if (!match) throw new Error(`no pending ${input.view} candidate on hole ${input.hole}`);
  match.state = 'rejected';
  next.candidates = candidates;
  return next;
}

/** Remove one gate for one sha. Approvals of other images stay. */
export function revokePlateApproval(course: CoursePackage, input: { hole: number; view: ImageryView; gate: ApprovalGate; sha256: string }): CoursePackage {
  const next = JSON.parse(JSON.stringify(course)) as CoursePackage;
  const before = next.plateApprovals ?? [];
  next.plateApprovals = before.filter((item) => !(item.hole === input.hole && item.view === input.view && item.gate === input.gate && item.sha256 === input.sha256));
  if (next.plateApprovals.length === before.length) throw new Error(`no ${input.gate} approval for hole ${input.hole} ${input.view} ${input.sha256}`);
  const geo = next.holes.find((item) => item.hole === input.hole)?.georef;
  if (geo && input.view === 'tactical') {
    if (input.gate === 'geographic' && geo.geographicApprovalSha256 === input.sha256) {
      geo.geographicApprovalSha256 = null;
      geo.humanAlignment = false;
    }
    if (input.gate === 'visual' && geo.visualApprovalSha256 === input.sha256) geo.visualApprovalSha256 = null;
  }
  return next;
}

export function listPlateApprovals(course: CoursePackage): { approvals: PlateApproval[]; candidates: PlateCandidate[] } {
  const approvals = [...(course.plateApprovals ?? [])].sort((a, b) => a.hole - b.hole || a.view.localeCompare(b.view) || a.gate.localeCompare(b.gate) || a.sha256.localeCompare(b.sha256));
  const candidates = [...(course.candidates ?? [])].sort((a, b) => a.hole - b.hole || a.view.localeCompare(b.view) || a.sha256.localeCompare(b.sha256));
  return { approvals, candidates };
}

/** Publish the newest visually approved candidate for each hole/view. */
export function publishApprovedCandidates(course: CoursePackage): CoursePackage {
  const next = JSON.parse(JSON.stringify(course)) as CoursePackage;
  const chosen = new Map<string, PlateCandidate>();
  for (const candidate of next.candidates ?? []) {
    if (candidate.state === 'rejected') continue;
    if (!plateVisuallyApproved(next, candidate.hole, candidate.view, candidate.sha256)) continue;
    chosen.set(`${candidate.hole}:${candidate.view}`, candidate);
  }
  for (const candidate of chosen.values()) {
    const hole = next.holes.find((item) => item.hole === candidate.hole);
    if (!hole || hole.images[candidate.view]?.sha256 === candidate.sha256) continue;
    hole.images[candidate.view] = candidate.image;
    if (candidate.view === 'tactical') {
      // An old image transform cannot validate a replacement image.
      hole.georef = null;
      hole.featuresVerified = false;
    }
  }
  next.candidates = (next.candidates ?? []).filter((candidate) => {
    const hole = next.holes.find((item) => item.hole === candidate.hole);
    const published = chosen.get(`${candidate.hole}:${candidate.view}`);
    // Consume approved competitors together, so another build cannot revert to an
    // older selection. Keep their approval history and files, plus all candidates
    // still awaiting review or explicitly rejected.
    if (published && hole?.images[candidate.view]?.sha256 === published.sha256 &&
        candidate.state === 'pending' && plateVisuallyApproved(next, candidate.hole, candidate.view, candidate.sha256)) return false;
    return hole?.images[candidate.view]?.sha256 !== candidate.sha256;
  });
  return next;
}
