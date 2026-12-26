import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { recordPlateApproval, rejectPlateCandidate, resolvePlateSha } from '../../packages/course/src/package/approvals';
import { refreshSheetStatus } from './sheet-status';
import { plateVisuallyApproved } from '../../packages/course/src/package/persist';
import type { ApprovalGate } from '../../packages/course/src/package/approvals';
import type { CoursePackage, ImageryView } from '../../packages/course/src/package/types';

function flag(name: string): string | null {
  const index = process.argv.indexOf(`--${name}`);
  if (index < 0) return null;
  return process.argv[index + 1] ?? null;
}

const id = process.argv[2];
const hole = Number(flag('hole'));
const view = flag('view') as ImageryView | null;
const by = flag('by');
const note = flag('note') ?? '';
const date = flag('date') ?? new Date().toISOString().slice(0, 10);
const score = flag('score');
const sha = flag('sha') ?? undefined;
const root = flag('root');
const coursesDir = root ? resolve(root) : resolve('courses');
const visual = process.argv.includes('--visual');
const geographic = process.argv.includes('--geographic');
const reject = process.argv.includes('--reject');
const gate: ApprovalGate | null = visual ? 'visual' : geographic ? 'geographic' : null;

if (!id || !Number.isInteger(hole) || (view !== 'cinematic' && view !== 'tactical') || [visual, geographic, reject].filter(Boolean).length !== 1 || (!reject && (!gate || !by))) {
  console.error('usage: courses:approve -- <id> --hole N --view cinematic|tactical (--visual | --geographic) --by <name> --note <text> [--sha <sha>] [--date YYYY-MM-DD]');
  console.error('       courses:approve -- <id> --hole N --view cinematic|tactical --reject [--sha <sha>]');
  process.exit(1);
}

const file = resolve(coursesDir, id, 'package.json');
const course = JSON.parse(readFileSync(file, 'utf8')) as CoursePackage;
const selectedSha = sha ? resolvePlateSha(course, hole, view, sha) : reject
  ? (course.candidates ?? []).filter((item) => item.hole === hole && item.view === view && item.state === 'pending').at(-1)?.sha256
  : undefined;
const next = reject
  ? rejectPlateCandidate(course, { hole, view, sha256: sha })
  : recordPlateApproval(course, { hole, view, gate: gate!, by: by!, note, date, score: score == null ? undefined : Number(score), sha256: sha });
writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
const touchedSha = selectedSha ?? (reject
  ? (next.candidates ?? []).filter((item) => item.hole === hole && item.view === view && item.state === 'rejected').at(-1)?.sha256
  : (next.plateApprovals ?? []).filter((item) => item.hole === hole && item.view === view && item.gate === gate).at(-1)?.sha256);
if (touchedSha) refreshSheetStatus(coursesDir, id, hole, view, touchedSha, reject ? 'rejected' : plateVisuallyApproved(next, hole, view, touchedSha) ? 'approved' : 'pending');
if (reject) console.log(`rejected ${id} hole ${hole} ${view} ${touchedSha ?? ''}`);
else console.log(`approved ${id} hole ${hole} ${view} ${gate} ${touchedSha ?? ''}`);
