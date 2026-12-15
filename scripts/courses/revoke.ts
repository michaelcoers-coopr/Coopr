import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { resolvePlateSha, revokePlateApproval, type ApprovalGate } from '../../packages/course/src/package/approvals';
import { refreshSheetStatus } from './sheet-status';
import type { CoursePackage, ImageryView } from '../../packages/course/src/package/types';

function flag(name: string): string | null {
  const index = process.argv.indexOf(`--${name}`);
  if (index < 0) return null;
  return process.argv[index + 1] ?? null;
}

const id = process.argv[2];
const hole = Number(flag('hole'));
const view = flag('view') as ImageryView | null;
const sha = flag('sha');
const root = flag('root');
const visual = process.argv.includes('--visual');
const geographic = process.argv.includes('--geographic');
const gate: ApprovalGate | null = visual ? 'visual' : geographic ? 'geographic' : null;

if (!id || !Number.isInteger(hole) || (view !== 'cinematic' && view !== 'tactical') || !gate || !sha) {
  console.error('usage: courses:revoke -- <id> --hole N --view cinematic|tactical (--visual | --geographic) --sha <sha256>');
  process.exit(1);
}

const coursesDir = root ? resolve(root) : resolve('courses');
const file = resolve(coursesDir, id, 'package.json');
const course = JSON.parse(readFileSync(file, 'utf8')) as CoursePackage;
const full = resolvePlateSha(course, hole, view, sha);
const next = revokePlateApproval(course, { hole, view, gate, sha256: full });
writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
if (gate === 'visual') refreshSheetStatus(coursesDir, id, hole, view, full, 'pending');
console.log(`revoked ${id} hole ${hole} ${view} ${gate} ${full}`);
