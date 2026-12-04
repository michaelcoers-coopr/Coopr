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
  const image = plateImage(next, input.hole, input.view, input.sha256);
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
  const match = [...candidates].reverse().find((item) => item.hole === input.hole && item.view === input.view && item.state === 'pending' && (!input.sha256 || item.sha256 === input.sha256));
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
  return next;
}

export function listPlateApprovals(course: CoursePackage): { approvals: PlateApproval[]; candidates: PlateCandidate[] } {
  const approvals = [...(course.plateApprovals ?? [])].sort((a, b) => a.hole - b.hole || a.view.localeCompare(b.view) || a.gate.localeCompare(b.gate) || a.sha256.localeCompare(b.sha256));
  const candidates = [...(course.candidates ?? [])].sort((a, b) => a.hole - b.hole || a.view.localeCompare(b.view) || a.sha256.localeCompare(b.sha256));
  return { approvals, candidates };
}

/** Publication step. An approved candidate becomes the live plate. A pending or rejected one does not. */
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
  }
  next.candidates = (next.candidates ?? []).filter((candidate) => {
    const hole = next.holes.find((item) => item.hole === candidate.hole);
    return hole?.images[candidate.view]?.sha256 !== candidate.sha256;
  });
  return next;
}
