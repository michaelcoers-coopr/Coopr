import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { listPlateApprovals } from '../../packages/course/src/package/approvals';
import type { CoursePackage } from '../../packages/course/src/package/types';

function flag(name: string): string | null {
  const index = process.argv.indexOf(`--${name}`);
  if (index < 0) return null;
  return process.argv[index + 1] ?? null;
}

const id = process.argv[2];
if (!id) {
  console.error('usage: courses:approvals -- <id> [--root <courses>]');
  process.exit(1);
}
const root = flag('root');
const file = resolve(root ? resolve(root) : resolve('courses'), id, 'package.json');
const course = JSON.parse(readFileSync(file, 'utf8')) as CoursePackage;
console.log(JSON.stringify(listPlateApprovals(course), null, 2));
